// 标签页闪烁通道。成功与失败对称：同一套 Doro 图标交替，标题文字区分。
// Interface = startFlashing(title) 单入口；全部状态私有于模块闭包。
// import 本模块零全局副作用——标题/favicon 快照与 focus 监听都发生在
// startFlashing 生命周期内（原版在模块求值期快照 document.title 并立即绑
// window focus 监听：ST 之后改过标题，stop 还原的就是过期标题——与 12-13
// 同族的初始化时序隐患，改为每次启动重新快照自愈）。
import { EXTENSION_FOLDER_PATH } from './constants.js';

const orangeFavicon = `/${EXTENSION_FOLDER_PATH}/Doro1.ico`;
const yellowFavicon = `/${EXTENSION_FOLDER_PATH}/Doro2.ico`;

// 换 favicon。cache buster 防浏览器缓存旧图标。
function setFavicon(href, useCacheBuster = false) {
    let faviconLink = document.querySelector("link[rel='icon']") || document.querySelector("link[rel='shortcut icon']");

    if (!faviconLink) {
        faviconLink = document.createElement('link');
        faviconLink.rel = 'shortcut icon';
        faviconLink.type = 'image/x-icon';
        document.head.appendChild(faviconLink);
    }

    faviconLink.href = useCacheBuster ? `${href}?v=${Date.now()}` : href;
}

// 状态私有：外部只有 startFlashing 一个行为（切回页面自停由内部监听负责）
let intervalId = null;
let isFlashing = false;
let originalTitle = null;
let originalFavicon = null;

// 切回标签页即停闪
function onWindowFocus() {
    stopFlashing();
}

/** 开始闪烁标题与 favicon。幂等；每次启动重新快照（两次闪烁之间 ST 可能合法改过标题）。 */
export function startFlashing(newTitle) {
    if (isFlashing) return;
    isFlashing = true;

    originalTitle = document.title;
    originalFavicon = document.querySelector("link[rel='icon']")?.href || document.querySelector("link[rel='shortcut icon']")?.href || '/favicon.ico';
    window.addEventListener('focus', onWindowFocus);

    let state = 0;
    intervalId = setInterval(() => {
        if (state === 0) {
            document.title = newTitle;
            setFavicon(orangeFavicon, true);
            state = 1;
        } else {
            document.title = originalTitle;
            setFavicon(yellowFavicon, true);
            state = 0;
        }
    }, 800);
}

/** 停止闪烁并还原标题/favicon。幂等；focus 监听随之注销。 */
function stopFlashing() {
    if (!isFlashing) return;
    isFlashing = false;

    clearInterval(intervalId);
    window.removeEventListener('focus', onWindowFocus);
    document.title = originalTitle;
    setFavicon(originalFavicon, false);
}
