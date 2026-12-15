// 装配入口 import 链测试——v2.0.0 发布事故：index.js 在仓库根引用 './xxx.js'，
// 模块实际在 src/ 下，浏览器 module script 解析 404、ST 吞成「[object Event]」。
// 此测试在 Node 侧静态扫描入口与全部模块的相对 import，把整条链锁死。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// ST 宿主模块（../../../script.js、../../extensions.js）在独立仓库里不存在——
// 部署进 third-party/ 后才解析得到，只有仓库内相对路径在本测试的管辖内。
const isHostImport = (spec) => spec.startsWith('..');

test('index.js 的每个仓库内相对 import 落点存在', () => {
    const entry = readFileSync(resolve(root, 'index.js'), 'utf8');
    const re = /from ['"](\.[^'"]+)['"]/g;
    let m;
    let count = 0;
    while ((m = re.exec(entry)) !== null) {
        if (isHostImport(m[1])) continue;
        const target = resolve(root, m[1]);
        assert.ok(existsSync(target), `index.js 引用的 ${m[1]} 不存在（解析到 ${target}）`);
        count++;
    }
    assert.ok(count >= 6, `入口应引用至少 6 个仓库内模块，实际 ${count}`);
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
