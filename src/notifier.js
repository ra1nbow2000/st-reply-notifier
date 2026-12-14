// 统一通知入口。三通道（声/闪/通知）在此对称分发——这是本插件的核心不变式：
// 任何原因导致没声音（开关关、音效选「无」、自动播放被浏览器拦截、系统静音），
// 闪烁与桌面通知照常工作，成功与失败一律有提示。
// 设置经 settings 存取口现取，不持引用（12-13 事故同构的引用依赖已消灭）。
import { REASON_SUCCESS, REASON_ERROR, SETTING_KEYS, REPORT_DEDUP_MS, STOP_ERROR_RECENCY_MS, ENDED_ERROR_RECENCY_MS, createGenerationState } from './constants.js';
import { getSetting } from './settings.js';
import { playSound } from './audio.js';
import { startFlashing } from './flash.js';
import { sendDesktopNotification } from './notification.js';

const FLASH_TITLES = Object.freeze({
    [REASON_SUCCESS]: '【新消息！】',
    [REASON_ERROR]: '【生成失败！】',
});

/**
 * 事件路径：生成结束（成功/失败上报）的统一入口。
 * 门槛策略在此显式化：声音不受聚焦门槛（响声给听得见的人）；
 * 闪烁与桌面通知只在页面未聚焦时触发（人在页面不需要提醒）。
 * @param {'success'|'error'} reason 触发原因
 */
export function notify(reason) {
    if (getSetting(SETTING_KEYS.SOUND)) {
        playSound(reason);
    }
    if (document.hasFocus()) return;
    if (getSetting(SETTING_KEYS.FLASH)) {
        startFlashing(FLASH_TITLES[reason]);
    }
    if (getSetting(SETTING_KEYS.NOTIFICATION)) {
        sendDesktopNotification(reason);
    }
}

/**
 * 试听：无条件响声（「启用提示音」开关管的是生成时响不响，不管试听——
 * 声音关着试听也必须有声，否则用户会误以为音效坏了）；
 * 音量与音效值按当前设置。不触发闪烁与桌面通知。
 * @param {'success'|'error'} kind
 */
export function previewSound(kind) {
    playSound(kind);
}

/**
 * 通道测试：三通道全管线，按当前配置走（不绕过任何开关，测的就是真实效果），
 * 仅绕过聚焦门槛——人守在页面上测，必然聚焦，不绕过什么都看不到。
 * @param {'success'|'error'} reason
 */
export function testPipeline(reason) {
    if (getSetting(SETTING_KEYS.SOUND)) {
        playSound(reason);
    }
    startFlashing(FLASH_TITLES[reason]);
    if (getSetting(SETTING_KEYS.NOTIFICATION)) {
        sendDesktopNotification(reason);
    }
}

/**
 * 生成状态机 + 事件接线。ST 1.19.1 只有 STARTED/STOPPED/ENDED 三个事件，
 * 失败检测由 fetch/toastr 拦截（detect.js）无条件上报。
 *
 * Interface = reportError() 单方法：上报一律收进来，生成态判定、时间窗口、
 * 提示去重全部内部私有——状态机的转移函数之外无任何代码能摸到状态。
 *
 * @param {object} params
 * @param {object} params.eventSource ST 事件总线
 * @param {object} params.event_types ST 事件枚举
 * @param {Function} [params.notifyFn] 通知回调（测试注入 fake；默认生产入口 notify）
 */
export function createGenerationTracker({ eventSource, event_types, notifyFn = notify }) {
    const state = createGenerationState();

    // 提示去重时钟。与 state.lastErrorTime 分工：lastErrorTime 服务状态机语义
    // （停止归类/结束判错的窗口判定），本时钟只管「连续错误不轰炸提示」。
    let lastNotifiedAt = 0;

    function onGenerationStarted() {
        state.isGenerating = true;
        state.wasStoppedOrError = false;
        // 每次生成干净开始：生成开始前的旧错误（上次 429 残留）不压制本次判定
        state.lastErrorTime = 0;
    }

    // 手动点「停止生成」：用户主动行为，不提示（12-14 定案，语义修正）。
    // 若停止归类窗内刚有 API 错误，说明是错误导致的自动停止，照常提示。
    function onGenerationStopped() {
        const errorJustHappened = Date.now() - state.lastErrorTime < STOP_ERROR_RECENCY_MS;
        state.isGenerating = false;
        if (errorJustHappened) return; // 已由错误路径提示过
        state.wasStoppedOrError = false; // 纯手动停止：既不算成功也不算失败
        console.log('[st-reply-notifier] 手动停止，不提示');
    }

    // 正常结束：无错误 → 成功提示；有错误 → 不做任何事（错误路径已提示过）。
    function onGenerationEnded() {
        const hasError = state.wasStoppedOrError || (Date.now() - state.lastErrorTime < ENDED_ERROR_RECENCY_MS);
        if (!hasError && state.isGenerating) {
            notifyFn(REASON_SUCCESS);
        }
        state.isGenerating = false;
        state.wasStoppedOrError = false;
    }

    /**
     * 失败上报入口（detect.js 双拦截无条件调用；生成态与去重在内部判定）。
     * @returns {boolean} 是否触发了失败提示
     */
    function reportError() {
        state.wasStoppedOrError = true;
        state.lastErrorTime = Date.now();
        // 非生成期错误：仅记录状态（下次生成开始时清零），不提示
        if (!state.isGenerating) return false;
        // 去重窗内的重复上报只提示一次
        const now = Date.now();
        if (now - lastNotifiedAt < REPORT_DEDUP_MS) return false;
        lastNotifiedAt = now;
        notifyFn(REASON_ERROR);
        return true;
    }

    eventSource.on(event_types.GENERATION_STARTED, onGenerationStarted);
    eventSource.on(event_types.GENERATION_STOPPED, onGenerationStopped);
    eventSource.on(event_types.GENERATION_ENDED, onGenerationEnded);

    return { reportError };
}
