// 音频资产清单与播放。零网络请求：清单写死仓库内全部文件。
// 设置经 settings 存取口现取，不持引用。
import { EXTENSION_FOLDER_PATH, REASON_SUCCESS, REASON_ERROR, createDefaultSettings } from './constants.js';
import { getSetting } from './settings.js';

// 内置音效固定清单（与仓库 audio/ 目录一一对应，34 个全量）。
// 12-13 之前用 HEAD 探测扫描文件夹，在部分环境不可靠还发网络请求，已废弃。
export const BUILTIN_SOUNDS = Object.freeze({
    [REASON_SUCCESS]: [
        'Ciallo.mp3',
        'man！.mp3',
        'okay.mp3',
        'voice.mp3',
        'what can i say.mp3',
        '叮咚鸡！.mp3',
        '咕咕嘎嘎.wav',
        '哈基米.mp3',
        '奖励.mp3',
        '新的订单查收.mp3',
        '星际曼波.mp3',
        '曼巴out.mp3',
        '曼波.mp3',
        '曼波傻笑.mp3',
        '曼波欧耶.mp3',
        '花Q.mp3',
    ],
    [REASON_ERROR]: [
        'Ciallo.mp3',
        'another.mp3',
        'error.mp3',
        'error_normal.mp3',
        'faq.mp3',
        'man！.mp3',
        'what can i say.mp3',
        '咕咕嘎嘎.wav',
        '哈基米.mp3',
        '奖励.mp3',
        '我劝你别用.mp3',
        '星际曼波.mp3',
        '曼巴out.mp3',
        '曼波.mp3',
        '曼波傻笑.mp3',
        '曼波欧耶.mp3',
        '钢管（音量注意）.mp3',
    ],
});

// ===== 音效值语法（'' / 内置文件名 / idb:<uuid>）的唯一 owner =====
// 构造与解析全部经这三个纯函数，前缀变更只动这里（见 GLOSSARY「音效值」）。
const IDB_VALUE_PREFIX = 'idb:';

/** 是否为自定义（IndexedDB）音效值 */
export function isCustomSound(value) {
    return typeof value === 'string' && value.startsWith(IDB_VALUE_PREFIX);
}

/** 由记录 ID 构造音效值 */
export function makeCustomValue(id) {
    return IDB_VALUE_PREFIX + id;
}

/** 从音效值解析记录 ID */
export function customIdOf(value) {
    return value.slice(IDB_VALUE_PREFIX.length);
}

// ===== 自定义音频（IndexedDB 本地上传） =====
const IDB_DB_NAME = 'st-reply-notifier';
const IDB_STORE = 'audios';

/**
 * customAudios: 内存清单，页面加载时从 IDB 载入。项结构：
 * { id, kind: 'success'|'error', type: 'idb', name, mime?, size?, createdAt, data?(Blob) }
 */
let customAudios = { [REASON_SUCCESS]: [], [REASON_ERROR]: [] };
let idbDb = null;

// 对象 URL 引用，更换音源时释放旧 URL，避免内存泄漏
let objectURLs = { [REASON_SUCCESS]: null, [REASON_ERROR]: null };

export function getCustomAudios() {
    return customAudios;
}

export function getCustomById(kind, id) {
    return (customAudios[kind] || []).find((x) => x.id === id);
}

// 打开或初始化 IndexedDB。旧库名 vertin-tips 由迁移函数处理（见 migrateIDB）。
async function openIDB() {
    if (idbDb) return idbDb;
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(IDB_DB_NAME, 1);
        request.onupgradeneeded = (ev) => {
            const db = ev.target.result;
            if (!db.objectStoreNames.contains(IDB_STORE)) {
                db.createObjectStore(IDB_STORE, { keyPath: 'id' });
            }
        };
        request.onsuccess = (ev) => {
            idbDb = ev.target.result;
            resolve(idbDb);
        };
        request.onerror = () => reject(request.error);
    });
}

/**
 * 上游 vertin-tips 把自定义音频存在 IndexedDB 库 "vertin-tips"。
 * 升级用户的手动上传不丢：打开旧库、全量复制到新库、旧库清空不删（保留回退余地）。
 * 旧库不存在或为空时静默跳过。
 */
async function migrateIDB() {
    try {
        const existed = await new Promise((resolve) => {
            const req = indexedDB.open('vertin-tips');
            req.onsuccess = (ev) => {
                const db = ev.target.result;
                if (!db.objectStoreNames.contains('audios')) { db.close(); resolve(false); return; }
                resolve(db);
            };
            req.onerror = () => resolve(false);
        });
        if (!existed) return;

        const legacyItems = await new Promise((resolve) => {
            const tx = existed.transaction('audios', 'readonly');
            const req = tx.objectStore('audios').getAll();
            req.onsuccess = () => resolve(req.result || []);
            req.onerror = () => resolve([]);
        }).finally(() => existed.close());
        if (!legacyItems.length) return;

        const migratedIds = [];
        for (const item of legacyItems) {
            if (!item?.id || !item?.data) continue;
            await new Promise((resolve) => {
                const tx = idbDb.transaction(IDB_STORE, 'readwrite');
                tx.objectStore(IDB_STORE).put(item);
                tx.oncomplete = () => { migratedIds.push(item.id); resolve(); };
                tx.onerror = () => resolve();
            });
        }
        console.log(`[${'st-reply-notifier'}] 已迁移 vertin-tips 自定义音频 ${migratedIds.length} 个`);
    } catch (e) {
        console.warn('[st-reply-notifier] 旧 IndexedDB 迁移跳过:', e?.message || e);
    }
}

function uuid() {
    try {
        if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
    } catch { /* 老 WebView 无 randomUUID，走降级路径 */ }
    return 'id-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10);
}

// 从 IDB 读取清单到内存
async function loadCustomAudios() {
    await openIDB();
    return new Promise((resolve, reject) => {
        const tx = idbDb.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).getAll();
        req.onsuccess = () => {
            const items = (req.result || []).filter((x) => x?.type === 'idb');
            customAudios[REASON_SUCCESS] = items.filter((x) => x.kind === REASON_SUCCESS);
            customAudios[REASON_ERROR] = items.filter((x) => x.kind === REASON_ERROR);
            resolve(items);
        };
        req.onerror = () => reject(req.error);
    });
}

// 初始化：迁移旧库 → 打开新库 → 载入清单
export async function initAudioStore() {
    await openIDB();
    await migrateIDB();
    await loadCustomAudios();
}

// 新增本地上传文件
export async function addCustomFile(kind, file) {
    await openIDB();
    const rec = {
        id: uuid(),
        kind,
        type: 'idb',
        name: file.name || 'audio',
        mime: file.type || 'audio/mpeg',
        size: file.size || 0,
        createdAt: Date.now(),
        data: file,
    };
    await new Promise((resolve, reject) => {
        const tx = idbDb.transaction(IDB_STORE, 'readwrite');
        const req = tx.objectStore(IDB_STORE).put(rec);
        req.onsuccess = async () => { await loadCustomAudios(); resolve(rec); };
        req.onerror = () => reject(req.error);
    });
    return rec;
}

// 删除自定义项
export async function deleteCustomItem(id) {
    await openIDB();
    await new Promise((resolve, reject) => {
        const tx = idbDb.transaction(IDB_STORE, 'readwrite');
        const req = tx.objectStore(IDB_STORE).delete(id);
        req.onsuccess = async () => { await loadCustomAudios(); resolve(); };
        req.onerror = () => reject(req.error);
    });
}

// ===== 播放器 =====
// Audio 实例缓存，键 = (音源值, 音量) 元组。调用时自检：键不符即重建——
// 缓存正确性由结构保证，不依赖任何「改设置后记得刷新」的调用纪律。
const audioCache = { [REASON_SUCCESS]: null, [REASON_ERROR]: null };
const cacheKeys = { [REASON_SUCCESS]: null, [REASON_ERROR]: null };

// idb 值失效时的回退目标：settings 默认值（仓库内置文件，永不失效）
function fallbackValue(kind) {
    return kind === REASON_SUCCESS ? createDefaultSettings().successSound : createDefaultSettings().errorSound;
}

/**
 * 按音源值构建 Audio 实例。值格式：
 *  - ''              → null（选「无」）
 *  - 'xxx.mp3'       → 内置音效
 *  - 'idb:<uuid>'    → IndexedDB 自定义音效；记录丢失时回退默认音（仅本次，不动设置）
 */
function buildAudio(kind, value, volume) {
    try {
        let effective = value;
        let src = '';

        // idb 值解析；记录丢失（清站点数据/换设备）→ 回退默认音，设置原样保留
        if (isCustomSound(value)) {
            const rec = getCustomById(kind, customIdOf(value));
            if (rec?.data) {
                // 重建前回收上一代对象 URL（每次重建必 revoke，泄漏面归零）
                if (objectURLs[kind]) URL.revokeObjectURL(objectURLs[kind]);
                const objUrl = URL.createObjectURL(rec.data);
                src = objUrl;
                objectURLs[kind] = objUrl;
            } else {
                effective = fallbackValue(kind);
                console.warn(`[st-reply-notifier] 自定义音效 ${value} 记录丢失，本次回退默认音`);
            }
        }

        if (!src && effective) {
            // URL 编码拼进路径：文件名含中文与全角标点
            src = `/${EXTENSION_FOLDER_PATH}/audio/${kind}/` + encodeURIComponent(effective);
        }
        if (!src) return null;

        const audio = new Audio(src);
        audio.volume = volume;
        audio.load();
        return audio;
    } catch (e) {
        console.error('[st-reply-notifier] 构建音频失败:', e);
        return null;
    }
}

/**
 * 播放。返回 true 表示已触发播放（即便被浏览器拦截也返回 true——
 * 拦截属环境问题，不该让调用方误以为“没配置声音”）。
 * 音源与音量现取；缓存键不符即重建（自愈）。
 * @returns {boolean}
 */
export function playSound(kind) {
    const value = kind === REASON_SUCCESS ? getSetting('successSound') : getSetting('errorSound');
    const volume = getSetting('volume');

    // 自检：键不符即重建（含首次懒建）
    if (!audioCache[kind] || cacheKeys[kind] !== `${value}|${volume}`) {
        audioCache[kind] = buildAudio(kind, value, volume);
        cacheKeys[kind] = `${value}|${volume}`;
    }
    const audio = audioCache[kind];
    if (!audio) return false;

    try {
        audio.currentTime = 0;
        audio.volume = volume;
        audio.play().catch((e) => {
            console.warn('[st-reply-notifier] 播放被浏览器拦截（自动播放策略）:', e?.message || e);
        });
        return true;
    } catch (e) {
        console.warn('[st-reply-notifier] 播放失败:', e?.message || e);
        return false;
    }
}
