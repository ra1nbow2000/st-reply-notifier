// 音效值三态语法纯函数测试（卡片 4 就位的 owner，卡片 7 盖上测试面）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isCustomSound, makeCustomValue, customIdOf, BUILTIN_SOUNDS } from '../src/audio.js';
import { REASON_SUCCESS, REASON_ERROR } from '../src/constants.js';

test('isCustomSound：三态取值分类', () => {
    assert.equal(isCustomSound(''), false);                    // 无
    assert.equal(isCustomSound('voice.mp3'), false);           // 内置文件名
    assert.equal(isCustomSound('idb:abc-123'), true);           // 自定义
    assert.equal(isCustomSound(null), false);                  // 非串
    assert.equal(isCustomSound(undefined), false);
    assert.equal(isCustomSound('idb:'), true);                  // 仅前缀也属自定义（查无记录由播放层回退）
});

test('makeCustomValue / customIdOf：构造与解析互逆', () => {
    const value = makeCustomValue('x-uuid-1');
    assert.equal(value, 'idb:x-uuid-1');
    assert.equal(customIdOf(value), 'x-uuid-1');
});

test('内置清单与仓库音频目录一一对应（防漏登记）', async () => {
    const { readdir } = await import('node:fs/promises');
    const path = await import('node:path');
    const root = path.resolve(import.meta.dirname, '..');

    for (const [kind, dir] of [[REASON_SUCCESS, 'success'], [REASON_ERROR, 'error']]) {
        const onDisk = await readdir(path.join(root, 'audio', dir));
        const declared = BUILTIN_SOUNDS[kind];
        assert.deepEqual([...declared].sort(), [...onDisk].sort(), `audio/${dir} 清单与磁盘不一致`);
    }
});
