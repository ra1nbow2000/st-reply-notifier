// 设置存取与迁移。扩展设置的唯一读写口，其余模块一律从这里拿。
import { EXTENSION_NAME, SETTING_KEYS, createDefaultSettings } from './constants.js';

/**
 * 等待 ST 把扩展设置载入完毕。
 * ST 启动序：initExtensions() 先于 getSettings()（script.js:745 vs 752），
 * 扩展脚本可能在设置加载完成前执行。不等就初始化，会拿到过期引用，
 * 后续任意一次保存都会把默认值写回、覆盖用户选择（12-13 事故根因）。
 * 兜底 3 秒：EXTENSION_SETTINGS_LOADED 若因异常未发，也照常初始化，
 * 拿默认值工作，不整页白屏。
 * @param {import('../../../script.js').eventSource} eventSource
 * @param {import('../../../script.js').event_types} event_types
 */
export async function waitForExtensionSettings(eventSource, event_types) {
    if (globalThis.extension_settings?.[EXTENSION_NAME]) return;
    await new Promise((resolve) => {
        const timer = setTimeout(resolve, 3000);
        eventSource.once(event_types.EXTENSION_SETTINGS_LOADED, () => {
            clearTimeout(timer);
            resolve();
        });
    });
}

/**
 * 初始化设置：新建对象合并默认值（不共享引用），处理旧键迁移。
 * @param {object} extension_settings ST 扩展设置容器
 * @returns {object} 本扩展的设置对象
 */
export function initSettings(extension_settings) {
    const existing = extension_settings[EXTENSION_NAME] || {};
    const settings = Object.assign({}, createDefaultSettings(), existing);
    extension_settings[EXTENSION_NAME] = settings;

    // vertin-tips 旧键迁移：enabled → soundEnabled
    if (existing.enabled !== undefined && existing.soundEnabled === undefined) {
        settings.soundEnabled = existing.enabled;
    }
    delete settings.enabled;

    // 上游 vertin-tips 的设置搬迁：键名一致的直接带走，
    // 其余（通知开关）用默认值。搬迁后清空旧键，只留本扩展的。
    const legacy = extension_settings['vertin-tips'];
    if (legacy && Object.keys(legacy).length) {
        for (const key of [SETTING_KEYS.SOUND, SETTING_KEYS.FLASH, 'volume', 'successSound', 'errorSound']) {
            if (legacy[key] !== undefined) {
                settings[key] = legacy[key];
            }
        }
        delete extension_settings['vertin-tips'];
        console.log(`[${EXTENSION_NAME}] 已迁移 vertin-tips 旧设置`);
    }

    // 值域清洗：布尔位必须是布尔，音量必须落在 0~1
    for (const key of [SETTING_KEYS.SOUND, SETTING_KEYS.FLASH, SETTING_KEYS.NOTIFICATION]) {
        if (typeof settings[key] !== 'boolean') {
            settings[key] = key === SETTING_KEYS.NOTIFICATION ? false : true;
        }
    }
    if (typeof settings.volume !== 'number' || settings.volume < 0 || settings.volume > 1) {
        settings.volume = 0.5;
    }

    return settings;
}

/**
 * 测试按钮用：把设置对象还原成报告字符串，便于诊断。
 */
export function describeSettings(settings) {
    return [
        `sound=${settings[SETTING_KEYS.SOUND]}`,
        `flash=${settings[SETTING_KEYS.FLASH]}`,
        `notification=${settings[SETTING_KEYS.NOTIFICATION]}`,
        `volume=${settings.volume}`,
        `success=${settings.successSound || '无'}`,
        `error=${settings.errorSound || '无'}`,
    ].join(' ');
}
