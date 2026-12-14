// 标签页闪烁通道。成功与失败对称：同一套 Doro 图标交替，标题文字区分。
import { EXTENSION_FOLDER_PATH } from './constants.js';

// 设置换 favicon 的辅助函数。cache buster 防浏览器缓存旧图标。
function setFavicon(href, useCacheBuster = false) {
    let faviconLink = document.querySelector("link[rel='icon']") || document.querySelector("link[rel='shortcut icon']");

    if (!faviconLink) {
        faviconLink = document.createElement('link');
        faviconLink.rel = 'shortcut icon';
        faviconLink.type = 'image/x-icon';
        document.head.appendChild(faviconLink);
    }

    let finalHref = href;
    if (useCacheBuster) {
        finalHref += `?v=${Date.now()}`;
    }
    faviconLink.href = finalHref;
}

/**
 * 闪烁管理器。start() 幂等：已在闪就不会重入；
 * 页面获得焦点即自停并还原标题与 favicon。
 */
export const tabFlasher = {
    originalTitle: document.title,
    originalFavicon: document.querySelector("link[rel='icon']")?.href || document.querySelector("link[rel='shortcut icon']")?.href || '/favicon.ico',
    intervalId: null,
    isFlashing: false,

    orangeFavicon: `/${EXTENSION_FOLDER_PATH}/Doro1.ico`,
    yellowFavicon: `/${EXTENSION_FOLDER_PATH}/Doro2.ico`,

    start: function (newTitle) {
        if (this.isFlashing) return;

        this.isFlashing = true;
        let state = 0;

        this.intervalId = setInterval(() => {
            if (state === 0) {
                document.title = newTitle;
                setFavicon(this.orangeFavicon, true);
                state = 1;
            } else {
                document.title = this.originalTitle;
                setFavicon(this.yellowFavicon, true);
                state = 0;
            }
        }, 800);
    },

    stop: function () {
        if (!this.isFlashing) return;

        this.isFlashing = false;
        clearInterval(this.intervalId);
        document.title = this.originalTitle;
        setFavicon(this.originalFavicon, false);
    },
};

// 用户切回标签页 → 停闪。绑定一次，模块加载即生效。
window.addEventListener('focus', () => {
    tabFlasher.stop();
});
