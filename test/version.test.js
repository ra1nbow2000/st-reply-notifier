// 版本号写在三处（manifest 给酒馆看、package.json 给 npm 看、入口日志给人看），
// 任何一处漏改都会对不上，这里钉死。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

test('版本号三处一致：manifest.json / package.json / 入口日志', () => {
    const manifest = JSON.parse(readFileSync(resolve(root, 'manifest.json'), 'utf8')).version;
    const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')).version;
    const logged = readFileSync(resolve(root, 'index.js'), 'utf8').match(/v(\d+\.\d+\.\d+) 已加载/)?.[1];

    assert.ok(manifest, 'manifest.json 缺 version');
    assert.ok(logged, 'index.js 里找不到「vX.Y.Z 已加载」');
    assert.equal(pkg, manifest, `package.json 是 ${pkg}，manifest.json 是 ${manifest}`);
    assert.equal(logged, manifest, `入口日志是 ${logged}，manifest.json 是 ${manifest}`);
});
