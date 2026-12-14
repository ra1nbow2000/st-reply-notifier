// 设置面板 UI。控件与 settings 对象直连；每次变更后 saveSettingsDebounced。
import { EXTENSION_NAME, SETTING_KEYS } from './constants.js';
import { BUILTIN_SOUNDS, getCustomAudios, getCustomById, addCustomFile, deleteCustomItem } from './audio.js';
import { requestNotificationPermission } from './notification.js';
import { notify } from './notifier.js';

// 控件 ID 前缀。扩展目录改名后 ID 也随之变，避免与旧扩展 vertin-tips 的残留 DOM/事件冲突。
const P = 'st-reply-notifier';

/**
 * 渲染设置面板并绑定事件。
 * @param {object} params
 * @param {object} params.settings 设置对象（settings.js initSettings 的返回值）
 * @param {Function} params.saveSettingsDebounced ST 的防抖保存
 * @param {Function} params.onAudioSourceChanged 换音源/音量后回调（重建 Audio 缓存）
 * @param {Function} params.testNotify 测试按钮回调：触发一次完整三通道
 */
export function renderSettingsUI({ settings, saveSettingsDebounced, onAudioSourceChanged, testNotify }) {
    const settingsHtml = `
    <div id="${P}-settings">
        <div class="inline-drawer">
            <div id="${P}-header" class="inline-drawer-toggle inline-drawer-header">
                <b>回复通知器 Reply Notifier</b>
                <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
            </div>
            <div id="${P}-content" class="inline-drawer-content" style="display: none;">
                <div style="padding: 10px;">
                    <div style="display: flex; gap: 20px; margin-bottom: 10px; flex-wrap: wrap;">
                        <label class="checkbox_label">
                            <input id="${P}-sound-enabled" type="checkbox" />
                            <span>启用提示音</span>
                        </label>
                        <label class="checkbox_label">
                            <input id="${P}-flash-enabled" type="checkbox" />
                            <span>启用标签页闪烁</span>
                        </label>
                        <label class="checkbox_label">
                            <input id="${P}-notification-enabled" type="checkbox" />
                            <span>启用桌面通知</span>
                        </label>
                    </div>

                    <!-- 通道测试 -->
                    <div style="margin-bottom: 10px;">
                        <button id="${P}-test-success" class="menu_button">
                            <i class="fa-solid fa-play"></i> 测试成功提示
                        </button>
                        <button id="${P}-test-error" class="menu_button">
                            <i class="fa-solid fa-play"></i> 测试失败提示
                        </button>
                    </div>

                    <!-- 成功提示音选择 -->
                    <div style="margin-bottom: 10px;">
                        <label>成功提示音:</label>
                        <div style="display: flex; gap: 5px; align-items: center; flex-wrap: wrap;">
                            <select id="${P}-success-select" class="text_pole" style="flex: 1; min-width: 220px;">
                                <option value="">无</option>
                            </select>
                            <button id="${P}-test-sound-success" class="menu_button" title="试听">
                                <i class="fa-solid fa-volume-high"></i>
                            </button>
                            <button id="${P}-upload-success" class="menu_button" title="上传本地文件">
                                <i class="fa-solid fa-upload"></i>
                            </button>
                            <button id="${P}-delete-success" class="menu_button" title="删除当前自定义音效" style="display:none;">
                                <i class="fa-solid fa-trash"></i>
                            </button>
                            <input id="${P}-file-success" type="file" accept="audio/*,.mp3,.wav,.ogg" style="display:none" />
                        </div>
                    </div>

                    <!-- 错误提示音选择 -->
                    <div style="margin-bottom: 10px;">
                        <label>错误提示音:</label>
                        <div style="display: flex; gap: 5px; align-items: center; flex-wrap: wrap;">
                            <select id="${P}-error-select" class="text_pole" style="flex: 1; min-width: 220px;">
                                <option value="">无</option>
                            </select>
                            <button id="${P}-test-sound-error" class="menu_button" title="试听">
                                <i class="fa-solid fa-volume-high"></i>
                            </button>
                            <button id="${P}-upload-error" class="menu_button" title="上传本地文件">
                                <i class="fa-solid fa-upload"></i>
                            </button>
                            <button id="${P}-delete-error" class="menu_button" title="删除当前自定义音效" style="display:none;">
                                <i class="fa-solid fa-trash"></i>
                            </button>
                            <input id="${P}-file-error" type="file" accept="audio/*,.mp3,.wav,.ogg" style="display:none" />
                        </div>
                    </div>

                    <!-- 音量控制 -->
                    <div style="margin-bottom: 10px;">
                        <label>
                            <div>音量: <span id="${P}-volume-value">50</span>%</div>
                            <input id="${P}-volume" type="range" min="0" max="100" value="50" style="width: 100%;" />
                        </label>
                    </div>

                    <div style="font-size: 12px; color: #888; line-height: 1.4;">
                        桌面通知需浏览器授权（首次开启时弹出）。三通道互相独立，关掉声音后闪烁与通知照常工作。
                    </div>
                </div>
            </div>
        </div>
    </div>`;

    $('#extensions_settings').append(settingsHtml);
    bindControls({ settings, saveSettingsDebounced, onAudioSourceChanged, testNotify });
    updateSelectOptions(settings);
}

function bindControls({ settings, saveSettingsDebounced, onAudioSourceChanged, testNotify }) {
    // ===== 三通道开关 =====
    $(`#${P}-sound-enabled`)
        .prop('checked', settings[SETTING_KEYS.SOUND])
        .on('change', function () {
            settings[SETTING_KEYS.SOUND] = $(this).prop('checked');
            saveSettingsDebounced();
        });

    $(`#${P}-flash-enabled`)
        .prop('checked', settings[SETTING_KEYS.FLASH])
        .on('change', function () {
            settings[SETTING_KEYS.FLASH] = $(this).prop('checked');
            saveSettingsDebounced();
        });

    // 桌面通知开关：打开时请求授权；拒绝则回弹开关并提示
    $(`#${P}-notification-enabled`)
        .prop('checked', settings[SETTING_KEYS.NOTIFICATION])
        .on('change', async function () {
            const checked = $(this).prop('checked');
            if (checked) {
                const perm = await requestNotificationPermission();
                if (perm !== 'granted') {
                    $(this).prop('checked', false);
                    settings[SETTING_KEYS.NOTIFICATION] = false;
                    if (window.toastr) {
                        toastr.warning(perm === 'unsupported' ? '此浏览器不支持桌面通知' : '桌面通知权限被拒绝，请在浏览器地址栏允许通知后重试');
                    }
                    saveSettingsDebounced();
                    return;
                }
            }
            settings[SETTING_KEYS.NOTIFICATION] = checked;
            saveSettingsDebounced();
        });

    // ===== 通道测试按钮：声+闪+通知全管线（闪烁绕过聚焦门槛）=====
    $(`#${P}-test-success`).on('click', () => testNotify('success'));
    $(`#${P}-test-error`).on('click', () => testNotify('error'));

    // ===== 音效选择 =====
    $(`#${P}-success-select`).on('change', function () {
        settings.successSound = $(this).val();
        saveSettingsDebounced();
        onAudioSourceChanged();
        updateDeleteButtonVisibility(settings);
    });

    $(`#${P}-error-select`).on('change', function () {
        settings.errorSound = $(this).val();
        saveSettingsDebounced();
        onAudioSourceChanged();
        updateDeleteButtonVisibility(settings);
    });

    // ===== 音量 =====
    $(`#${P}-volume`)
        .val(settings.volume * 100)
        .on('input', function () {
            const volume = $(this).val() / 100;
            settings.volume = volume;
            $(`#${P}-volume-value`).text($(this).val());
            saveSettingsDebounced();
        });

    $(`#${P}-volume-value`).text(Math.round(settings.volume * 100));

    // ===== 试听（只响声，不触发闪/通知）=====
    $(`#${P}-test-sound-success`).on('click', () => notify({ reason: 'success', settings, soundOnly: true }));
    $(`#${P}-test-sound-error`).on('click', () => notify({ reason: 'error', settings, soundOnly: true }));

    // ===== 上传 =====
    function validateFile(file) {
        if (!file) return '未选择文件';
        const okType = file.type?.startsWith('audio/') || /\.(mp3|wav|ogg)$/i.test(file.name || '');
        if (!okType) return '仅支持音频文件（mp3/wav/ogg）';
        if (file.size > 10 * 1024 * 1024) return '文件过大（>10MB）';
        return '';
    }

    async function afterAdd(kind, rec) {
        const value = `idb:${rec.id}`;
        if (kind === 'success') settings.successSound = value;
        else settings.errorSound = value;
        saveSettingsDebounced();
        updateSelectOptions(settings);
        onAudioSourceChanged();
        if (window.toastr) toastr.success('已添加并选中音频');
    }

    $(`#${P}-upload-success`).on('click', () => $(`#${P}-file-success`).val('').trigger('click'));
    $(`#${P}-file-success`).on('change', async function () {
        const file = this.files && this.files[0];
        const msg = validateFile(file);
        if (msg) { if (window.toastr) toastr.error(msg); return; }
        try {
            const rec = await addCustomFile('success', file);
            await afterAdd('success', rec);
        } catch (e) {
            console.error(`[${EXTENSION_NAME}] 上传失败:`, e);
            if (window.toastr) toastr.error('添加失败');
        }
    });

    $(`#${P}-upload-error`).on('click', () => $(`#${P}-file-error`).val('').trigger('click'));
    $(`#${P}-file-error`).on('change', async function () {
        const file = this.files && this.files[0];
        const msg = validateFile(file);
        if (msg) { if (window.toastr) toastr.error(msg); return; }
        try {
            const rec = await addCustomFile('error', file);
            await afterAdd('error', rec);
        } catch (e) {
            console.error(`[${EXTENSION_NAME}] 上传失败:`, e);
            if (window.toastr) toastr.error('添加失败');
        }
    });

    // ===== 删除自定义音效 =====
    async function handleDelete(kind) {
        const val = kind === 'success' ? settings.successSound : settings.errorSound;
        if (!val || typeof val !== 'string' || !val.startsWith('idb:')) {
            if (window.toastr) toastr.warning('只能删除自定义音效');
            return;
        }
        const rec = getCustomById(kind, val.slice(4));
        const name = rec?.name || '此音效';
        if (!confirm(`确定要删除「${name}」吗？此操作不可恢复。`)) return;

        try {
            await deleteCustomItem(val.slice(4));
            if (kind === 'success') settings.successSound = '';
            else settings.errorSound = '';
            saveSettingsDebounced();
            updateSelectOptions(settings);
            onAudioSourceChanged();
            if (window.toastr) toastr.success('已删除音效');
        } catch (e) {
            console.error(`[${EXTENSION_NAME}] 删除失败:`, e);
            if (window.toastr) toastr.error('删除失败');
        }
    }

    $(`#${P}-delete-success`).on('click', () => handleDelete('success'));
    $(`#${P}-delete-error`).on('click', () => handleDelete('error'));

    // ===== 折叠面板 =====
    $(`#${P}-header`).off('click').on('click', function (e) {
        e.preventDefault();
        e.stopPropagation();

        const content = $(`#${P}-content`);
        const icon = $(this).find('.inline-drawer-icon');

        if (content.is(':visible')) {
            content.slideUp(200);
            icon.removeClass('up').addClass('down');
        } else {
            content.slideDown(200);
            icon.removeClass('down').addClass('up');
        }
    });
}

// 构建下拉选项（内置 + 自定义），回显当前值。
function updateSelectOptions(settings) {
    const successSelect = $(`#${P}-success-select`);
    const errorSelect = $(`#${P}-error-select`);
    const customs = getCustomAudios();

    const fill = (select, kind, builtinList, settingsValue) => {
        select.empty();
        select.append('<option value="">无</option>');

        builtinList.forEach((file) => {
            const label = file.replace(/\.[^/.]+$/, '');
            select.append(`<option value="${file}">${label}</option>`);
        });

        (customs[kind] || []).forEach((rec) => {
            const value = `idb:${rec.id}`;
            const label = `[自定义] ${rec.name || ('音频 ' + rec.id.slice(0, 6))}`;
            select.append(`<option value="${value}">${label}</option>`);
        });

        // 回显：值存在但清单没有（如手动编辑 settings）→ 补一个选项避免显示“无”
        if (settingsValue && !select.find(`option[value="${settingsValue}"]`).length) {
            const label = settingsValue.replace(/\.[^/.]+$/, '');
            select.append(`<option value="${settingsValue}">${label}（未探测到）</option>`);
        }
        select.val(settingsValue || '');
    };

    fill(successSelect, 'success', BUILTIN_SOUNDS.success, settings.successSound);
    fill(errorSelect, 'error', BUILTIN_SOUNDS.error, settings.errorSound);

    updateDeleteButtonVisibility(settings);
}

function updateDeleteButtonVisibility(settings) {
    $(`#${P}-delete-success`).toggle(typeof settings.successSound === 'string' && settings.successSound.startsWith('idb:'));
    $(`#${P}-delete-error`).toggle(typeof settings.errorSound === 'string' && settings.errorSound.startsWith('idb:'));
}
