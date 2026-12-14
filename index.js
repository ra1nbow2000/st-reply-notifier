// 装配入口。只做初始化与接线，业务逻辑全部在 src/ 模块里。
import { eventSource, event_types, saveSettingsDebounced } from '../../../script.js';
import { extension_settings } from '../../extensions.js';
import { EXTENSION_NAME } from './constants.js';
import { waitForExtensionSettings, initSettings } from './settings.js';
import { initAudioStore, refreshAudioCache } from './audio.js';
import { notify, createGenerationTracker } from './notifier.js';
import { interceptFetchErrors, interceptToastrErrors } from './detect.js';
import { renderSettingsUI } from './ui.js';

jQuery(async () => {
    // 1. 等 ST 扩展设置载入完毕（initExtensions 先于 getSettings 的竞态，12-13 事故根因）
    await waitForExtensionSettings(eventSource, event_types);

    // 2. 初始化设置存取口（注入宿主容器与保存函数；含 vertin-tips 旧设置迁移，
    //    迁移发生时立即落盘）
    const migrated = initSettings(extension_settings, saveSettingsDebounced);
    if (migrated) {
        console.log(`[${EXTENSION_NAME}] vertin-tips 设置已迁移并落盘`);
    }

    // 3. 初始化音频（含 vertin-tips 旧 IndexedDB 自定义音效迁移），失败不阻断
    try {
        await initAudioStore();
    } catch (e) {
        console.warn(`[${EXTENSION_NAME}] IndexedDB 初始化失败，自定义音效不可用:`, e);
    }
    refreshAudioCache();

    // 4. 生成状态机 + 三事件接线（设置由存取口现取，不注入）
    const tracker = createGenerationTracker({ eventSource, event_types });

    // 5. 失败检测双拦截（fetch / toastr）
    interceptFetchErrors(tracker);
    interceptToastrErrors(tracker);

    // 6. 设置面板
    renderSettingsUI({
        onAudioSourceChanged: () => refreshAudioCache(),
        testNotify: (reason) => {
            // 通道测试：强制绕过聚焦门槛，声+闪+通知全管线走一遍
            notify({ reason, force: true });
        },
    });

    console.log(`[${EXTENSION_NAME}] v2.0.0 已加载（fork 自 RaphllA/vertin-tips）`);
});
