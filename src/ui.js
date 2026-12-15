// 设置面板 UI。渲染 + 绑定；设置读写全部走 settings 存取口（setSetting 内嵌保存）。
// 音效选择器（成功/错误）按 kind 参数化为单份 bindSoundPicker——改行为只动一处。
import { EXTENSION_NAME, SETTING_KEYS, REASON_SUCCESS, REASON_ERROR } from './constants.js';
import { getSetting, setSetting } from './settings.js';
import { BUILTIN_SOUNDS, getCustomAudios, getCustomById, addCustomFile, deleteCustomItem, isCustomSound, makeCustomValue, customIdOf } from './audio.js';
import { requestNotificationPermission } from './notification.js';
import { previewSound } from './notifier.js';

// 控件 ID 前缀。ST 以目录名作为扩展 ID，避免与旧扩展 vertin-tips 的残留 DOM/事件冲突。
const P = 'st-reply-notifier';

// 音效选择器配置：kind（触发原因枚举，同时是控件 ID 后缀）+ 设置键 + 面板标签。
// 双胞胎的「差异」全部浓缩在这里——其余代码只有一份。
const PICKERS = [
    { kind: REASON_SUCCESS, key: 'successSound', label: '成功提示音' },
    { kind: REASON_ERROR, key: 'errorSound', label: '错误提示音' },
];

/** 单个音效选择器的 HTML 块（按 cfg 参数化；首尾零空白——append 解析多行字符串时杂散换行会变成游离文本节点） */
function pickerHtml(cfg) {
    return `
                    <!-- ${cfg.label}选择 -->
                    <div style="margin-bottom: 10px;">
                        <label>${cfg.label}:</label>
                        <div style="display: flex; gap: 5px; align-items: center; flex-wrap: wrap;">
                            <select id="${P}-${cfg.kind}-select" class="text_pole" style="flex: 1; min-width: 220px;">
                                <option value="">无</option>
                            </select>
                            <button id="${P}-test-sound-${cfg.kind}" class="menu_button" title="试听">
                                <i class="fa-solid fa-volume-high"></i>
                            </button>
                            <button id="${P}-upload-${cfg.kind}" class="menu_button" title="上传本地文件">
                                <i class="fa-solid fa-upload"></i>
                            </button>
                            <button id="${P}-delete-${cfg.kind}" class="menu_button" title="删除当前自定义音效" style="display:none;">
                                <i class="fa-solid fa-trash"></i>
                            </button>
                            <input id="${P}-file-${cfg.kind}" type="file" accept="audio/*,.mp3,.wav,.ogg" style="display:none" />
                        </div>
                    </div>`.trim();
}

/**
 * 渲染设置面板并绑定事件。
 * @param {object} params
 * @param {Function} params.testNotify 测试按钮回调：触发一次完整三通道
 */
export function renderSettingsUI({ testNotify }) {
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

                    <!-- 通道测试。ST 的 .menu_button 是 width:min-content + display:flex，
                         带文字的按钮会被压成单字宽的竖条（中文逐字可断行），须显式还原宽度 -->
                    <div style="display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 10px;">
                        <button id="${P}-test-success" class="menu_button" style="width: auto; white-space: nowrap;">
                            <i class="fa-solid fa-play"></i> 测试成功提示
                        </button>
                        <button id="${P}-test-error" class="menu_button" style="width: auto; white-space: nowrap;">
                            <i class="fa-solid fa-play"></i> 测试失败提示
                        </button>
                    </div>

                    ${PICKERS.map(pickerHtml).join('')}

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
    bindControls({ testNotify });
    updateSelectOptions();
}

function bindControls({ testNotify }) {
    // ===== 三通道开关（写走 setSetting，保存内嵌）=====
    $(`#${P}-sound-enabled`)
        .prop('checked', getSetting(SETTING_KEYS.SOUND))
        .on('change', function () {
            setSetting(SETTING_KEYS.SOUND, $(this).prop('checked'));
        });

    $(`#${P}-flash-enabled`)
        .prop('checked', getSetting(SETTING_KEYS.FLASH))
        .on('change', function () {
            setSetting(SETTING_KEYS.FLASH, $(this).prop('checked'));
        });

    // 桌面通知开关：打开时请求授权；拒绝则回弹开关并提示
    $(`#${P}-notification-enabled`)
        .prop('checked', getSetting(SETTING_KEYS.NOTIFICATION))
        .on('change', async function () {
            const checked = $(this).prop('checked');
            if (checked) {
                const perm = await requestNotificationPermission();
                if (perm !== 'granted') {
                    $(this).prop('checked', false);
                    setSetting(SETTING_KEYS.NOTIFICATION, false);
                    if (window.toastr) {
                        toastr.warning(perm === 'unsupported' ? '此浏览器不支持桌面通知' : '桌面通知权限被拒绝，请在浏览器地址栏允许通知后重试');
                    }
                    return;
                }
            }
            setSetting(SETTING_KEYS.NOTIFICATION, checked);
        });

    // ===== 通道测试按钮：声+闪+通知全管线（闪烁绕过聚焦门槛）=====
    $(`#${P}-test-success`).on('click', () => testNotify(REASON_SUCCESS));
    $(`#${P}-test-error`).on('click', () => testNotify(REASON_ERROR));

    // ===== 音效选择器（双胞胎按 cfg 参数化为单份）=====
    PICKERS.forEach(bindSoundPicker);

    // ===== 音量 =====
    $(`#${P}-volume`)
        .val(getSetting('volume') * 100)
        .on('input', function () {
            setSetting('volume', $(this).val() / 100);
            $(`#${P}-volume-value`).text($(this).val());
        });

    $(`#${P}-volume-value`).text(Math.round(getSetting('volume') * 100));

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

/** 单个音效选择器的全部行为（选择/试听/上传/删除） */
function bindSoundPicker(cfg) {
    // 下拉选择：写走存取口，保存内嵌
    $(`#${P}-${cfg.kind}-select`).on('change', function () {
        setSetting(cfg.key, $(this).val());
    });

    // 试听（只响声，不触发闪/通知）
    $(`#${P}-test-sound-${cfg.kind}`).on('click', () => previewSound(cfg.kind));

    // 上传本地文件 → IndexedDB，值构造经 makeCustomValue（语法唯一 owner 在 audio.js）
    $(`#${P}-upload-${cfg.kind}`).on('click', () => $(`#${P}-file-${cfg.kind}`).val('').trigger('click'));
    $(`#${P}-file-${cfg.kind}`).on('change', async function () {
        const file = this.files && this.files[0];
        const msg = validateFile(file);
        if (msg) { if (window.toastr) toastr.error(msg); return; }
        try {
            const rec = await addCustomFile(cfg.kind, file);
            setSetting(cfg.key, makeCustomValue(rec.id));
            updateSelectOptions();
            if (window.toastr) toastr.success('已添加并选中音频');
        } catch (e) {
            console.error(`[${EXTENSION_NAME}] 上传失败:`, e);
            if (window.toastr) toastr.error('添加失败');
        }
    });

    // 删除当前自定义音效
    $(`#${P}-delete-${cfg.kind}`).on('click', async function () {
        const val = getSetting(cfg.key);
        if (!isCustomSound(val)) {
            if (window.toastr) toastr.warning('只能删除自定义音效');
            return;
        }
        const id = customIdOf(val);
        const rec = getCustomById(cfg.kind, id);
        const name = rec?.name || '此音效';
        if (!confirm(`确定要删除「${name}」吗？此操作不可恢复。`)) return;

        try {
            await deleteCustomItem(id);
            setSetting(cfg.key, '');
            updateSelectOptions();
            if (window.toastr) toastr.success('已删除音效');
        } catch (e) {
            console.error(`[${EXTENSION_NAME}] 删除失败:`, e);
            if (window.toastr) toastr.error('删除失败');
        }
    });
}

function validateFile(file) {
    if (!file) return '未选择文件';
    const okType = file.type?.startsWith('audio/') || /\.(mp3|wav|ogg)$/i.test(file.name || '');
    if (!okType) return '仅支持音频文件（mp3/wav/ogg）';
    if (file.size > 10 * 1024 * 1024) return '文件过大（>10MB）';
    return '';
}

// 构建下拉选项（内置 + 自定义），回显当前值（存取口现取）。
function updateSelectOptions() {
    const customs = getCustomAudios();

    for (const cfg of PICKERS) {
        const select = $(`#${P}-${cfg.kind}-select`);
        const settingsValue = getSetting(cfg.key);

        select.empty();
        select.append('<option value="">无</option>');

        BUILTIN_SOUNDS[cfg.kind].forEach((file) => {
            const label = file.replace(/\.[^/.]+$/, '');
            select.append(`<option value="${file}">${label}</option>`);
        });

        (customs[cfg.kind] || []).forEach((rec) => {
            const value = makeCustomValue(rec.id);
            const label = `[自定义] ${rec.name || ('音频 ' + rec.id.slice(0, 6))}`;
            select.append(`<option value="${value}">${label}</option>`);
        });

        // 回显：值存在但清单没有（如手动编辑 settings）→ 补一个选项避免显示“无”
        if (settingsValue && !select.find(`option[value="${settingsValue}"]`).length) {
            const label = settingsValue.replace(/\.[^/.]+$/, '');
            select.append(`<option value="${settingsValue}">${label}（未探测到）</option>`);
        }
        select.val(settingsValue || '');
    }

    updateDeleteButtonVisibility();
}

// 删除按钮仅当选中自定义音效时显示
function updateDeleteButtonVisibility() {
    for (const cfg of PICKERS) {
        $(`#${P}-delete-${cfg.kind}`).toggle(isCustomSound(getSetting(cfg.key)));
    }
}
