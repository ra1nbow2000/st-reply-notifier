// 面板标记的静态回归测试。
// 事故：ST 的 .menu_button 是 width:min-content + display:flex（style.css:3826），
// 纯图标按钮正好，带文字的按钮被压成单字宽的竖条（中文逐字可断行）。
// 这类问题只有真浏览器看得出来，Node 测试拿不到布局，故对标记做静态约束。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ui = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../src/ui.js'), 'utf8');

test('带文字的 .menu_button 必须显式还原宽度', () => {
    const re = /<button\b([^>]*)>([\s\S]*?)<\/button>/g;
    let m;
    let checked = 0;
    while ((m = re.exec(ui)) !== null) {
        const attrs = m[1];
        if (!/class="[^"]*\bmenu_button\b/.test(attrs)) continue;
        const text = m[2].replace(/<[^>]+>/g, '').trim();
        if (!text) continue; // 纯图标按钮：min-content 正好，无需处理
        checked++;
        assert.ok(/width:\s*auto/.test(attrs), `按钮「${text}」带文字但未设 width:auto`);
    }
    assert.ok(checked >= 2, `应至少检查到 2 个带文字的 menu_button，实际 ${checked}`);
});
