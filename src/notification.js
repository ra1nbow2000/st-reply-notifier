// 桌面通知通道（Notification API）。默认关闭；开启时请求一次授权。
// 成功 5 秒 / 失败 10 秒自动关闭；点通知切回酒馆；tag 去重防连续失败堆一排。

const DEFAULT_DURATION_MS = { success: 5000, error: 10000 };
const NOTIFICATION_TAG = 'st-reply-notifier-event';

const COPY = Object.freeze({
    success: { title: 'SillyTavern', body: 'AI 回复已完成' },
    error: { title: 'SillyTavern', body: '生成失败' },
});

/**
 * 请求桌面通知权限（打开开关时调用一次）。
 * @returns {Promise<'granted'|'denied'|'default'|'unsupported'>}
 */
export async function requestNotificationPermission() {
    if (!('Notification' in window)) return 'unsupported';
    if (Notification.permission === 'granted') return 'granted';
    if (Notification.permission === 'denied') return 'denied';
    try {
        return await Notification.requestPermission();
    } catch {
        return 'denied';
    }
}

/**
 * 发桌面通知。返回 true 表示已发出。
 * 前置条件由 notify()（notifier.js）判定：开关开、权限 granted、页面未聚焦。
 */
export function sendDesktopNotification(reason) {
    if (!('Notification' in window) || Notification.permission !== 'granted') return false;

    const copy = COPY[reason];
    if (!copy) return false;

    try {
        const notification = new Notification(copy.title, {
            body: copy.body,
            tag: NOTIFICATION_TAG,      // 同 tag 新通知顶掉旧通知：连续失败只挂一条
            icon: '/favicon.ico',
        });

        // 点通知 → 聚焦酒馆标签页
        notification.onclick = () => {
            window.focus();
            notification.close();
        };

        // 自动关闭
        const duration = DEFAULT_DURATION_MS[reason] || 5000;
        setTimeout(() => notification.close(), duration);

        return true;
    } catch (e) {
        console.warn('[st-reply-notifier] 桌面通知发送失败:', e?.message || e);
        return false;
    }
}
