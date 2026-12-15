// 设置存取口（seam：extension_settings 容器由装配层注入一次）。
// Interface = waitForExtensionSettings / initSettings / getSetting / setSetting。
// 读写全部穿透 extension_settings[EXTENSION_NAME] 槽位现取现写——
// 槽位对象被宿主替换时调用方手里的引用自动失效重指，引用身份是无关紧要的实现细节
// （12-13 设置覆盖事故的根因正是「持引用 + 引用过期」，此处从结构上消灭）。
import { EXTENSION_NAME, SETTING_KEYS, createDefaultSettings } from './constants.js';

// 宿主容器与防抖保存由装配层（index.js）在 init 时注入；
// 模块不 import 宿主，保持可脱离 ST 单测。
let hostContainer = null;
let hostSave = null;

/**
 * 等待 ST 把扩展设置载入完毕。
 * ST 启动序：initExtensions() 先于 getSettings()（script.js:745 vs 752），
 * 扩展脚本可能在设置加载完成前执行。不等就初始化，会拿到过期引用，
 * 后续任意一次保存都会把默认值写回、覆盖用户选择（12-13 事故根因）。
 * 兜底 3 秒：EXTENSION_SETTINGS_LOADED 若因异常未发，也照常初始化。
 * 容器由调用方传入：此刻 initSettings 还没跑，模块内的容器引用必然是空的，
 * 拿它判断「设置已加载」永远不成立，会在事件早于扩展触发时白等满 3 秒。
 */
export async function waitForExtensionSettings(container, eventSource, event_types) {
    if (container?.[EXTENSION_NAME]) return;
    await new Promise((resolve) => {
        const timer = setTimeout(resolve, 3000);
        eventSource.once(event_types.EXTENSION_SETTINGS_LOADED, () => {
            clearTimeout(timer);
            resolve();
        });
    });
}

/**
 * 初始化：注入宿主依赖、合并默认值、执行一次性旧版迁移。
 * @param {object} container ST 的 extension_settings 容器
 * @param {Function} saveFn ST 的 saveSettingsDebounced
 * @returns {boolean} 是否发生了迁移（供装配层记日志）
 */
export function initSettings(container, saveFn) {
    hostContainer = container;
    hostSave = saveFn;

    const existing = container[EXTENSION_NAME] || {};
    const settings = Object.assign({}, createDefaultSettings(), existing);
    container[EXTENSION_NAME] = settings;

    // vertin-tips 旧键迁移：enabled → soundEnabled
    if (existing.enabled !== undefined && existing.soundEnabled === undefined) {
        settings.soundEnabled = existing.enabled;
    }
    delete settings.enabled;

    let migrated = migrateLegacy(container, settings);

    // 值域清洗：布尔位必须是布尔，音量必须落在 0~1
    for (const key of [SETTING_KEYS.SOUND, SETTING_KEYS.FLASH, SETTING_KEYS.NOTIFICATION]) {
        if (typeof settings[key] !== 'boolean') {
            settings[key] = key === SETTING_KEYS.NOTIFICATION ? false : true;
        }
    }
    if (typeof settings.volume !== 'number' || settings.volume < 0 || settings.volume > 1) {
        settings.volume = 0.5;
    }

    // 迁移结果立即落盘：不依赖用户后续在面板里改任何设置
    if (migrated) hostSave?.();
    return migrated;
}

/**
 * 一次性迁移：上游 vertin-tips 的设置搬迁。键名一致的直接带走，
 * 其余（通知开关）用默认值。完成后删除旧键，只留本扩展的。
 * 私有函数：一次性历史路径，不导出。
 */
function migrateLegacy(container, settings) {
    const legacy = container['vertin-tips'];
    if (!legacy || !Object.keys(legacy).length) return false;

    for (const key of [SETTING_KEYS.SOUND, SETTING_KEYS.FLASH, 'volume', 'successSound', 'errorSound']) {
        if (legacy[key] !== undefined) {
            settings[key] = legacy[key];
        }
    }
    delete container['vertin-tips'];
    console.log(`[${EXTENSION_NAME}] 已迁移 vertin-tips 旧设置`);
    return true;
}

/** 槽位现取。init 未跑或容器被换时返回 null，调用方自行判断（装配序保证 init 先于一切读写）。 */
function slot() {
    return hostContainer?.[EXTENSION_NAME] ?? null;
}

/**
 * 读一个设置。缺键时兜默认值——未来版本新增键，旧用户自动拿默认值无感升级。
 * @returns {*} 键值或默认值；init 未完成时返回默认值
 */
export function getSetting(key) {
    const s = slot();
    if (s && s[key] !== undefined) return s[key];
    return createDefaultSettings()[key];
}

/**
 * 唯一写入口：写入槽位并内嵌防抖保存。「改了设置必须保存」由结构保证。
 */
export function setSetting(key, value) {
    const s = slot();
    if (!s) {
        console.warn(`[${EXTENSION_NAME}] setSetting(${key}) 先于 init，忽略`);
        return;
    }
    s[key] = value;
    hostSave?.();
}
