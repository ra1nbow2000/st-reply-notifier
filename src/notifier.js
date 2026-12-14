// 统一通知入口。三通道（声/闪/通知）在此对称分发——这是本插件的核心不变式：
// 任何原因导致没声音（开关关、音效选「无」、自动播放被浏览器拦截、系统静音），
// 闪烁与桌面通知照常工作，成功与失败一律有提示。
import { REASON_SUCCESS, REASON_ERROR, SETTING_KEYS, DEDUP_WINDOW_MS } from './constants.js';
import { playSound } from './audio.js';
import { tabFlasher } from './flash.js';
import { sendDesktopNotification } from './notification.js';

const FLASH_TITLES = Object.freeze({
    [REASON_SUCCESS]: '【新消息！】',
    [REASON_ERROR]: '【生成失败！】',
});

/**
 * 统一通知入口。所有触发源（生成结束、错误检测、测试按钮）都只调这里。
 * @param {object} params
 * @param {'success'|'error'} params.reason 触发原因
 * @param {object} params.settings 扩展设置对象
 * @param {boolean} [params.force] 测试按钮用：绕过聚焦门槛
 * @param {boolean} [params.soundOnly] 试听按钮用：只响声，不触发闪/通知
 */
export function notify({ reason, settings, force = false, soundOnly = false }) {
    // ===== 声音通道（独立判定，不与任何视觉通道耦合）=====
    if (settings[SETTING_KEYS.SOUND]) {
        playSound(reason, settings);
    }

    if (soundOnly) return;

    // ===== 标签页闪烁通道（独立判定）=====
    const flashGate = force || !document.hasFocus();
    if (settings[SETTING_KEYS.FLASH] && flashGate) {
        tabFlasher.start(FLASH_TITLES[reason]);
    }

    // ===== 桌面通知通道（独立判定）=====
    const notificationGate = force || !document.hasFocus();
    if (settings[SETTING_KEYS.NOTIFICATION] && notificationGate) {
        sendDesktopNotification(reason);
    }
}

// ===== 失败去重 =====
// 同一次失败会被 fetch 拦截和 toastr 拦截各报一次（甚至多次），
// 去重后只触发一次提示。1 秒窗口与 12-13 版本一致。
let lastNotifiedAt = 0;

/**
 * 失败提示入口（带去重）。多条错误检测路径共用。
 * @returns {boolean} true = 本次报告触发了提示；false = 窗口内重复，已忽略
 */
export function notifyErrorDeduped(settings, force = false) {
    const now = Date.now();
    if (now - lastNotifiedAt < DEDUP_WINDOW_MS) return false;
    lastNotifiedAt = now;
    notify({ reason: REASON_ERROR, settings, force });
    return true;
}

/**
 * 生成状态机 + 事件接线。ST 1.19.1 只有 STARTED/STOPPED/ENDED 三个事件，
 * 失败检测依赖 fetch/toastr 拦截（detect.js），这里只管状态流转与终局判定。
 */
export function createGenerationTracker({ settings, eventSource, event_types }) {
    const state = { isGenerating: false, wasStoppedOrError: false, lastErrorTime: 0 };

    function onGenerationStarted() {
        state.isGenerating = true;
        state.wasStoppedOrError = false;
    }

    // 手动点「停止生成」：用户主动行为，不提示（12-14 定案，语义修正）。
    // 若 1 秒内刚有 API 错误，说明是错误导致的自动停止，照常提示。
    function onGenerationStopped() {
        const errorJustHappened = Date.now() - state.lastErrorTime < DEDUP_WINDOW_MS;
        state.isGenerating = false;
        if (errorJustHappened) return; // 已由错误路径提示过
        state.wasStoppedOrError = false; // 纯手动停止：既不算成功也不算失败
        console.log('[st-reply-notifier] 手动停止，不提示');
    }

    // 正常结束：无错误 → 成功提示；有错误 → 不做任何事（错误路径已提示过）。
    function onGenerationEnded() {
        const hasError = state.wasStoppedOrError || (Date.now() - state.lastErrorTime < DEDUP_WINDOW_MS * 2);
        if (!hasError && state.isGenerating) {
            notify({ reason: REASON_SUCCESS, settings });
        }
        state.isGenerating = false;
        state.wasStoppedOrError = false;
    }

    // 错误检测路径（fetch 拦截 / toastr 拦截）回调。
    // 返回值：是否触发提示（去重后）。
    function reportError() {
        state.wasStoppedOrError = true;
        state.lastErrorTime = Date.now();
        if (state.isGenerating) {
            return notifyErrorDeduped(settings);
        }
        return false;
    }

    eventSource.on(event_types.GENERATION_STARTED, onGenerationStarted);
    eventSource.on(event_types.GENERATION_STOPPED, onGenerationStopped);
    eventSource.on(event_types.GENERATION_ENDED, onGenerationEnded);

    return { state, reportError };
}
