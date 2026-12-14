// 失败检测：fetch 拦截 + toastr 拦截。ST 1.19.1 没有专门的失败事件，
// 这两条路是失败检测的唯一来源，检测到后统一交给 tracker.reportError()。
import { GENERATION_TOAST_KEYWORDS } from './constants.js';

// 常见 HTTP 错误码与错误关键词。toastr 拦截据此识别生成相关错误。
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
 * 拦截 window.fetch：生成期间 API 请求返回 4xx/5xx 或网络异常 → 报错误。
 * @param {object} tracker createGenerationTracker 的返回值
 */
export function interceptFetchErrors(tracker) {
    const originalFetch = window.fetch;

    window.fetch = async function (...args) {
        try {
            const response = await originalFetch.apply(this, args);
            const url = args[0]?.toString?.() || '';
            const isApi = url.includes('/api/');
            const isError = !response.ok && response.status >= 400;

            if (isApi && isError && tracker.state.isGenerating) {
                console.log(`[st-reply-notifier] HTTP 错误 ${response.status} - ${url}`);
                tracker.reportError();
            }
            return response;
        } catch (error) {
            const url = args[0]?.toString?.() || '';
            if (url.includes('/api/') && tracker.state.isGenerating) {
                console.log(`[st-reply-notifier] 网络错误: ${error.message}`);
                tracker.reportError();
            }
            throw error;
        }
    };
}

/**
 * 拦截 toastr.error：识别生成相关 API 错误。
 * 命中时除报告错误外，还把该 toast 改写为常驻 + 关闭按钮（12-14 定案）：
 * 错误详情需要用户回来处理，4 秒自动消失会错过。其余 toast 一概不动。
 * toastr 2.1.3 支持 per-call timeOut: 0 + closeButton（已核实）。
 * @param {object} tracker
 */
export function interceptToastrErrors(tracker) {
    const originalToastrError = window.toastr.error;

    window.toastr.error = function (message, title, options) {
        const fullText = `${title || ''} ${message || ''}`;
        let isApiError = false;

        if (title && (title.includes('API') || title.includes('Error') || title.includes('Failed') || title.includes('error'))) {
            isApiError = true;
        }
        for (const pattern of HTTP_ERROR_PATTERNS) {
            if (pattern.test(fullText)) { isApiError = true; break; }
        }

        // 常驻改写仅限生成相关错误 toast（ST 主链路两个标题），
        // 避免“角色重命名失败”等无关提示也被钉在屏幕上。
        // 错误通知的口径更宽：生成期间任何 API 味的错误 toast 都算失败。
        const isGenerationRelated = isApiError
            && GENERATION_TOAST_KEYWORDS.some((kw) => fullText.includes(kw));

        if (isGenerationRelated && typeof message === 'string') {
            options = Object.assign({}, options, {
                timeOut: 0,               // 常驻
                extendedTimeOut: 0,
                closeButton: true,        // 手点关
                preventDuplicates: true,
            });
        }

        if (isApiError && tracker.state.isGenerating) {
            tracker.reportError();
        }

        return originalToastrError.call(this, message, title, options);
    };
}
