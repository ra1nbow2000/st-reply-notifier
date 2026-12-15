// 装配入口。只做初始化与接线，业务逻辑全部在 src/ 模块里。
// 宿主 import 层级（与 vertin-tips 原版一致，部署位置决定）：
// 本文件位于 public/scripts/extensions/third-party/<name>/，故
// 主脚本 script.js 在 public 根 = 四级上；extensions.js 在 public/scripts/ = 三级上。
// v2.0.0 曾写成三级/二级上（解析到 /scripts/script.js 与 /scripts/extensions/
// extensions.js，均 403），模块图解析失败被 ST 吞成「[object Event]」。
import { eventSource, event_types, saveSettingsDebounced } from '../../../../script.js';
import { extension_settings } from '../../../extensions.js';
import { EXTENSION_NAME } from './src/constants.js';
import { waitForExtensionSettings, initSettings } from './src/settings.js';
import { initAudioStore } from './src/audio.js';
import { testPipeline, createGenerationTracker } from './src/notifier.js';
import { interceptFetchErrors, interceptToastrErrors } from './src/detect.js';
import { renderSettingsUI } from './src/ui.js';

jQuery(async () => {
    try {
        await main();
    } catch (e) {
        // ST 加载器只会把异常吞成「[object Event]」——真实栈在这里打出来
        console.error(`[${EXTENSION_NAME}] 初始化失败:`, e);
    }
});

async function main() {
    // 1. 等 ST 扩展设置载入完毕（initExtensions 先于 getSettings 的竞态，12-13 事故根因）
    await waitForExtensionSettings(extension_settings, eventSource, event_types);

    // 2. 初始化设置存取口（注入宿主容器与保存函数）。新槽位首次建立时迁入 vertin-tips
    //    旧设置，之后只清掉被旧扩展再造出来的旧键；有改动就立即落盘
    const settingsChanged = initSettings(extension_settings, saveSettingsDebounced);
    if (settingsChanged) {
        console.log(`[${EXTENSION_NAME}] vertin-tips 旧设置已处理并落盘`);
    }

    // 3. 初始化音频（首次运行时迁入 vertin-tips 旧 IndexedDB 自定义音效），失败不阻断
    try {
        await initAudioStore();
    } catch (e) {
        console.warn(`[${EXTENSION_NAME}] IndexedDB 初始化失败，自定义音效不可用:`, e);
    }

    // 4. 生成状态机 + 三事件接线（设置由存取口现取，不注入）
    const tracker = createGenerationTracker({ eventSource, event_types });

    // 5. 失败检测双拦截（fetch / toastr）
    interceptFetchErrors(tracker);
    interceptToastrErrors(tracker);

    // 6. 设置面板（通道测试按钮 = testPipeline：按当前配置走全管线，绕聚焦门槛）
    renderSettingsUI({ testNotify: testPipeline });

    console.log(`[${EXTENSION_NAME}] v2.0.2 已加载（fork 自 RaphllA/vertin-tips）`);
}
