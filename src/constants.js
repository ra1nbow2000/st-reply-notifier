// st-reply-notifier — 模块间共享的常量与类型约定（JSDoc 形式，零依赖）
// 扩展标识。ST 以目录名作为扩展 ID，extension_settings 键也用它。
export const EXTENSION_NAME = 'st-reply-notifier';

// 前端脚本路径（服务器侧），音效与图标的 URL 前缀由此拼出。
export const EXTENSION_FOLDER_PATH = `scripts/extensions/third-party/${EXTENSION_NAME}`;

// 触发原因。所有通道只认这两个语义，不再各自判断成功失败。
export const REASON_SUCCESS = 'success';
export const REASON_ERROR = 'error';

// 通道开关名。设置对象上只有这三个布尔位 + 音效相关字段。
export const SETTING_KEYS = Object.freeze({
    SOUND: 'soundEnabled',
    FLASH: 'flashTabEnabled',
    NOTIFICATION: 'notificationEnabled',
});

// 默认设置。手写对象而非展开 defaultSettings，避免 12-13 那类共享引用事故。
export function createDefaultSettings() {
    return {
        soundEnabled: true,
        flashTabEnabled: true,
        notificationEnabled: false,
        volume: 0.5,
        successSound: 'voice.mp3',
        errorSound: 'error_normal.mp3',
    };
}

// 生成状态机。generationState 的唯一权威定义。
export function createGenerationState() {
    return {
        isGenerating: false,
        wasStoppedOrError: false,
        lastErrorTime: 0,
    };
}

// 三个独立的时间窗（原 DEDUP_WINDOW_MS 一常量三用，耦合拆除——
// 调任何一个不再无声改变另外两个的语义）：
// 失败去重：同一次失败在 fetch 拦截与 toastr 拦截两条路上各报一次，窗口内只提示一次
export const REPORT_DEDUP_MS = 1000;
// 停止归类：手动停止时，窗口内刚发生过错误 → 视为错误导致的自动停止（照常提示）
export const STOP_ERROR_RECENCY_MS = 1000;
// 结束判错：生成结束时，窗口内发生过错误 → 不播成功音
export const ENDED_ERROR_RECENCY_MS = 2000;

// 生成相关的 API 路径。toastr 拦截只在命中这些词时才改写常驻，
// 避免把“角色重命名失败”这类无关 toast 也钉在屏幕上。
export const GENERATION_TOAST_KEYWORDS = [
    'API Error',
    'Text generation error',
    '生成失败',
];
