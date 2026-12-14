// 失败检测：fetch 拦截 + toastr 拦截。ST 1.19.1 没有专门的失败事件，
// 这两条路是失败检测的唯一来源。检测到错误一律上报 tracker.reportError()，
// 生成态判定与提示去重由状态机内部私有（本模块不读任何状态）。
// 两个拦截器都返回 unpatch 句柄：测试与热重载可还原宿主全局。
import { GENERATION_TOAST_KEYWORDS } from './constants.js';

// 常见 HTTP 错误码与错误关键词（纯数据，供 classifyGenerationToast 使用）
const HTTP_ERROR_PATTERNS = [
    /\b4\d\d\b/, /\b5\d\d\b/, // 4xx/5xx 简化匹配：避免逐个列举 40 个状态码
    /unauthorized/i, /forbidden/i, /not found/i, /bad request/i,
    /internal server error/i, /service unavailable/i, /gateway timeout/i,
    /too many requests/i, /rate limit/i, /quota exceeded/i,
    /network error/i, /connection refused/i, /timeout/i,
    /failed to fetch/i, /fetch error/i, /request failed/i,
    /ECONNREFUSED/, /ETIMEDOUT/, /ENOTFOUND/, /ECONNRESET/,
];

/**
 * toast 归类（纯函数，Node 可直接测——不碰 window/toastr）。
 * @param {string|null} title
 * @param {string|null} message
 * @returns {{isApiError: boolean, makePersistent: boolean}}
 *  - isApiError：生成失败信号（宽口径：任何 API 味的错误 toast）
 *  - makePersistent：是否改写为常驻+关闭按钮（窄口径：仅 ST 主链路的
 *    生成相关标题，避免「角色重命名失败」等无关提示也被钉屏）
 */
export function classifyGenerationToast(title, message) {
    const fullText = `${title || ''} ${message || ''}`;

    let isApiError = false;
    if (title && (title.includes('API') || title.includes('Error') || title.includes('Failed') || title.includes('error'))) {
        isApiError = true;
    }
    if (HTTP_ERROR_PATTERNS.some((p) => p.test(fullText))) {
        isApiError = true;
    }

    const makePersistent = isApiError
        && GENERATION_TOAST_KEYWORDS.some((kw) => fullText.includes(kw));

    return { isApiError, makePersistent };
}

/**
 * 拦截 window.fetch：API 请求返回 4xx/5xx 或网络异常 → 无条件上报。
 * @param {object} tracker createGenerationTracker 的返回值
 * @returns {Function} unpatch 句柄
 */
export function interceptFetchErrors(tracker) {
    const originalFetch = window.fetch;

    window.fetch = async function (...args) {
        try {
            const response = await originalFetch.apply(this, args);
            const url = args[0]?.toString?.() || '';

            // 无条件上报：生成态判定在状态机内部
            if (url.includes('/api/') && !response.ok && response.status >= 400) {
                console.log(`[st-reply-notifier] HTTP 错误 ${response.status} - ${url}`);
                tracker.reportError();
            }
            return response;
        } catch (error) {
            const url = args[0]?.toString?.() || '';
            if (url.includes('/api/')) {
                console.log(`[st-reply-notifier] 网络错误: ${error.message}`);
                tracker.reportError();
            }
            throw error;
        }
    };

    return () => { window.fetch = originalFetch; };
}

/**
 * 拦截 toastr.error：归类经 classifyGenerationToast 纯函数；命中的生成相关
 * 错误 toast 改写为常驻 + 关闭按钮（12-14 定案：错误详情需要用户回来处理，
 * 4 秒自动消失会错过）。其余 toast 一概不动。
 * toastr 2.1.3 支持 per-call timeOut: 0 + closeButton（已核实）。
 * @param {object} tracker
 * @returns {Function} unpatch 句柄
 */
export function interceptToastrErrors(tracker) {
    const originalToastrError = window.toastr.error;

    window.toastr.error = function (message, title, options) {
        const { isApiError, makePersistent } = classifyGenerationToast(title, message);

        if (makePersistent && typeof message === 'string') {
            options = Object.assign({}, options, {
                timeOut: 0,               // 常驻
                extendedTimeOut: 0,
                closeButton: true,        // 手点关
                preventDuplicates: true,
            });
        }

        if (isApiError) {
            tracker.reportError();
        }

        return originalToastrError.call(this, message, title, options);
    };

    return () => { window.toastr.error = originalToastrError; };
}
