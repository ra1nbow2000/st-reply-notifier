// toast 归类纯函数测试（卡片 7 抽出的 classifyGenerationToast——
// 想测「这条 toast 算不算生成错误」不再需要伪造 window.toastr）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyGenerationToast } from '../src/detect.js';

test('ST 主链路生成错误：宽口径命中 + 常驻改写', () => {
    // script.js:5475 主路径
    let r = classifyGenerationToast('API Error', 'Request failed with status 429');
    assert.equal(r.isApiError, true);
    assert.equal(r.makePersistent, true);

    // script.js:5593 流式错误路径
    r = classifyGenerationToast('Text generation error', 'upstream returned 502');
    assert.equal(r.isApiError, true);
    assert.equal(r.makePersistent, true);
});

test('API 味但非生成主链路：上报但不常驻（窄口径）', () => {
    const r = classifyGenerationToast('Error', 'Could not save character (500)');
    assert.equal(r.isApiError, true);
    assert.equal(r.makePersistent, false, '无关错误 toast 不钉屏');
});

test('纯 HTTP 错误码也走宽口径（无 API/Error 标题）', () => {
    const r = classifyGenerationToast(null, 'HTTP 500: internal server error');
    assert.equal(r.isApiError, true);
    assert.equal(r.makePersistent, false);
});

test('与生成无关的普通错误：双 false，一概不动', () => {
    // 「角色重命名失败」类：标题不含 API/Error，正文不含错误码/关键词
    const r = classifyGenerationToast('Rename Character', 'Something went wrong');
    assert.equal(r.isApiError, false);
    assert.equal(r.makePersistent, false);
});

test('网络异常关键词（ECONNRESET / timeout / failed to fetch）', () => {
    assert.equal(classifyGenerationToast(null, 'ECONNRESET socket hang up').isApiError, true);
    assert.equal(classifyGenerationToast('Error', 'gateway timeout').isApiError, true);
    assert.equal(classifyGenerationToast(null, 'Failed to fetch').isApiError, true);
});

test('常规数字不误报（不含 4xx/5xx 三位数）', () => {
    // 100/200/300 区段不该命中 \b4\d\d\b / \b5\d\d\b
    assert.equal(classifyGenerationToast(null, 'progress 200 ok').isApiError, false, '200 是状态码成功值');
});
