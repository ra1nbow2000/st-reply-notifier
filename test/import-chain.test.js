// 装配入口 import 链测试——两次发布事故的教训固化：
// ① index.js 在仓库根引用 './xxx.js'，模块实际在 src/ 下 → 模块图 404；
// ② 宿主 import 层级写错（'../../../script.js' 应为四级上），解析到
//    /scripts/script.js 与 /scripts/extensions/extensions.js（均 404）→ 模块图 404。
// 两种失败都被 ST 加载器吞成「加载失败：[object Event]」，Node --check 与
// 直接 import src/ 的单测全都照不出来，故入口的引用规格必须在此锁死。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

test('index.js 的仓库内相对 import 落点存在（./src/*）', () => {
    const entry = readFileSync(resolve(root, 'index.js'), 'utf8');
    const re = /from ['"](\.[^'"]+)['"]/g;
    let m;
    let count = 0;
    while ((m = re.exec(entry)) !== null) {
        const spec = m[1];
        if (spec.startsWith('..')) continue; // 宿主引用由下一条测试按字面量锁死
        const target = resolve(root, spec);
        assert.ok(existsSync(target), `index.js 引用的 ${spec} 不存在（解析到 ${target}）`);
        count++;
    }
    assert.ok(count >= 6, `入口应引用至少 6 个仓库内模块，实际 ${count}`);
});

test('index.js 的宿主 import 层级正确（按部署位置 public/scripts/extensions/third-party/<name>/ 锁死字面量）', () => {
    const entry = readFileSync(resolve(root, 'index.js'), 'utf8');
    // 主脚本在 public 根 → 四级上；extensions.js 在 public/scripts/ → 三级上
    assert.ok(
        /from ['"]\.\.\/\.\.\/\.\.\/\.\.\/script\.js['"]/.test(entry),
        "宿主 script.js 引用必须是 '../../../../script.js'（public 根的主脚本）",
    );
    assert.ok(
        /from ['"]\.\.\/\.\.\/\.\.\/extensions\.js['"]/.test(entry),
        "宿主 extensions.js 引用必须是 '../../../extensions.js'（public/scripts/ 的模块）",
    );
});

test('src/ 各模块的相对 import 落点存在', () => {
    for (const f of readdirSync(resolve(root, 'src'))) {
        if (!f.endsWith('.js')) continue;
        const src = readFileSync(resolve(root, 'src', f), 'utf8');
        const re = /from ['"](\.[^'"]+)['"]/g;
        let m;
        while ((m = re.exec(src)) !== null) {
            const target = resolve(root, 'src', m[1]);
            assert.ok(existsSync(target), `src/${f} 引用的 ${m[1]} 不存在`);
        }
    }
});
