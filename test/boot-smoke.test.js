// 启动冒烟测试：按酒馆的真实目录结构搭一棵临时目录树，用桩文件充当酒馆的两个宿主脚本，
// 真的 import 入口并跑完初始化，再走一遍「成功」「失败」两条事件路径。
//
// 为什么需要它：v2.0.0 两次把加载不了的版本发了出去（入口引用路径错，模块图在浏览器里直接失败）。
// node --check 不解析 import，eslint 也不解析，直接 import src/ 的单测不经过入口——
// 只有「真的把入口加载起来」能抓到这类错，顺带也抓「导出名不存在」。
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, copyFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const tmpRoots = [];
after(() => { for (const d of tmpRoots) rmSync(d, { recursive: true, force: true }); });

const NAME = 'st-reply-notifier';
const EXT_URL = `/scripts/extensions/third-party/${NAME}`;

// 宿主桩。只写酒馆真实导出的名字：script.js 再导出 events.js 的 eventSource / event_types
// 并导出 saveSettingsDebounced；scripts/extensions.js 导出 extension_settings。
// 入口要新引用宿主的别的名字时，先去酒馆源码里核对确实存在，再往这里加。
const STUB_SCRIPT = `
export const event_types = {
    EXTENSION_SETTINGS_LOADED: 'extension_settings_loaded',
    GENERATION_STARTED: 'generation_started',
    GENERATION_STOPPED: 'generation_stopped',
    GENERATION_ENDED: 'generation_ended',
};
export const eventSource = {
    on: (name, fn) => globalThis.__smoke.hooks.push([name, fn]),
    once: (name, fn) => {
        globalThis.__smoke.hooks.push([name, fn]);
        if (globalThis.__smoke.fireSettingsEvent) setTimeout(() => fn(), 0);
    },
};
export const saveSettingsDebounced = () => { globalThis.__smoke.saves += 1; };
`;
const STUB_EXTENSIONS = `export const extension_settings = globalThis.__smoke.container;\n`;

// 可持久化的 IndexedDB 桩。backing 是「库名 → { stores: Map<仓库名, Map<id, 记录>> }」，
// 在多次 boot 之间共享同一个 backing，就能验证「跨页面加载」的行为。
// 对齐真实 IDB 的三个要点：新建库先回调 onupgradeneeded；请求都是异步回调；写操作完成后回调事务的 oncomplete。
function fakeIndexedDB(backing) {
    const request = (run, tx) => {
        const r = {};
        setTimeout(() => {
            r.result = run();
            r.onsuccess?.({ target: { result: r.result } });
            if (tx) setTimeout(() => tx.oncomplete?.(), 0);
        }, 0);
        return r;
    };
    const dbApi = (name) => {
        const db = backing.get(name);
        return {
            objectStoreNames: { contains: (s) => db.stores.has(s) },
            createObjectStore: (s) => { db.stores.set(s, new Map()); },
            close() {},
            transaction: (s) => {
                const store = db.stores.get(s);
                if (!store) throw new Error(`NotFoundError: 仓库 ${s} 不存在`);
                const tx = { oncomplete: null, onerror: null };
                tx.objectStore = () => ({
                    getAll: () => request(() => [...store.values()], tx),
                    get: (id) => request(() => store.get(id), tx),
                    put: (rec) => request(() => { store.set(rec.id, rec); }, tx),
                    delete: (id) => request(() => { store.delete(id); }, tx),
                });
                return tx;
            },
        };
    };
    return {
        open: (name) => {
            const r = {};
            setTimeout(() => {
                const fresh = !backing.has(name);
                if (fresh) backing.set(name, { stores: new Map() });
                if (fresh) r.onupgradeneeded?.({ target: { result: dbApi(name) } });
                r.result = dbApi(name);
                r.onsuccess?.({ target: { result: r.result } });
            }, 0);
            return r;
        },
    };
}

// jQuery 链式桩：任何方法调用记一笔并返回自身，只有 length 给数值。
// 它验证不了控件行为，但记下了「绑定时用了哪些选择器」，用来核对标记与绑定对得上。
function jQueryStub(calls) {
    const chain = (selector) => {
        const fn = () => chain(selector);
        return new Proxy(fn, {
            get: (_, key) => (key === 'length'
                ? 0
                : (...args) => { calls.push([selector, key, args]); return chain(selector); }),
            apply: () => chain(selector),
        });
    };
    return chain;
}

/**
 * 搭目录树、装全局桩、加载入口并跑完初始化。
 * @param {object} opts
 * @param {string} opts.label
 * @param {boolean} [opts.withIDB]
 * @param {boolean} [opts.fireSettingsEvent] 模拟「设置加载事件晚于扩展注册」（真实时序）
 * @param {object} [opts.settings] 酒馆 extension_settings 容器的初始内容
 * @param {Map} [opts.idbBacking] IndexedDB 桩的后备存储；多次 boot 传同一个即可模拟跨页面加载
 */
async function boot({ label, withIDB = true, fireSettingsEvent = true, settings = {}, idbBacking }) {
    const dir = mkdtempSync(join(tmpdir(), `strn-smoke-${label}-`));
    tmpRoots.push(dir);
    const ext = join(dir, 'public', 'scripts', 'extensions', 'third-party', NAME);
    mkdirSync(join(dir, 'public', 'scripts'), { recursive: true });
    mkdirSync(join(ext, 'src'), { recursive: true });
    writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
    writeFileSync(join(dir, 'public', 'script.js'), STUB_SCRIPT);
    writeFileSync(join(dir, 'public', 'scripts', 'extensions.js'), STUB_EXTENSIONS);
    copyFileSync(join(root, 'index.js'), join(ext, 'index.js'));
    for (const f of readdirSync(join(root, 'src'))) copyFileSync(join(root, 'src', f), join(ext, 'src', f));

    const rec = {
        hooks: [], saves: 0, audios: [], plays: [], toastr: [], errors: [], warns: [],
        main: null, container: settings, fireSettingsEvent,
    };
    const calls = [];
    const $ = jQueryStub(calls);

    // 装全局桩，记下原值以便还原
    const stubs = {
        __smoke: rec,
        window: globalThis,
        document: {
            title: 'SillyTavern',
            hasFocus: () => true,
            querySelector: () => null,
            head: { appendChild() {} },
            createElement: () => ({}),
            addEventListener() {},
        },
        jQuery: (fn) => { rec.main = fn; },
        $,
        toastr: { error: (...args) => rec.toastr.push(args) },
        fetch: async () => { throw new Error('冒烟测试里不该出现网络请求'); },
        Audio: class {
            constructor(src) { this.src = src; rec.audios.push(this); }
            load() {}
            play() { rec.plays.push(this.src); return Promise.resolve(); }
        },
        indexedDB: withIDB ? fakeIndexedDB(idbBacking ?? new Map()) : undefined,
    };
    const saved = {};
    for (const [k, v] of Object.entries(stubs)) { saved[k] = globalThis[k]; globalThis[k] = v; }
    const realConsole = { log: console.log, info: console.info, warn: console.warn, error: console.error };
    console.log = console.info = () => {};
    console.warn = (...a) => rec.warns.push(a.map(String).join(' '));
    console.error = (...a) => rec.errors.push(a.map((x) => String(x?.message ?? x)).join(' '));

    const restore = () => {
        Object.assign(console, realConsole);
        for (const [k, v] of Object.entries(saved)) globalThis[k] = v;
    };

    // 模块图链接：引用路径错或导出名不存在，这一行就抛
    await import(pathToFileURL(join(ext, 'index.js')).href);
    assert.ok(rec.main, '入口没有向 jQuery 注册初始化回调');
    await rec.main();

    const appended = calls.find(([s, m]) => s === '#extensions_settings' && m === 'append');
    const html = appended?.[2]?.[0];
    const emit = (name) => rec.hooks.filter(([n]) => n === name).forEach(([, fn]) => fn());
    return { rec, calls, html, emit, restore };
}

test('全新安装：入口能加载，面板挂上，事件接上，控件与绑定对得上', async () => {
    const app = await boot({ label: 'fresh' });
    try {
        const { rec, html, calls } = app;
        assert.deepEqual(rec.errors, [], '初始化期间不应出现 console.error');
        assert.ok(typeof html === 'string' && html.includes('回复通知器 Reply Notifier'), '设置面板没有挂到 #extensions_settings');

        for (const name of ['generation_started', 'generation_stopped', 'generation_ended']) {
            assert.equal(rec.hooks.filter(([n]) => n === name).length, 1, `${name} 应恰好注册一次`);
        }

        const bound = [...new Set(calls
            .filter(([s]) => typeof s === 'string' && s.startsWith('#') && s !== '#extensions_settings')
            .map(([s]) => s.slice(1)))];
        assert.ok(bound.length >= 15, `绑定时应引用一批控件 id，实际只有 ${bound.length}`);
        for (const id of bound) assert.ok(html.includes(`id="${id}"`), `绑定了 #${id}，面板标记里却没有这个控件`);

        // 成功一轮：开始 → 结束
        app.emit('generation_started');
        app.emit('generation_ended');

        // 失败一轮：酒馆弹出错误 toast，被改写成常驻，同时走失败提示
        app.emit('generation_started');
        globalThis.toastr.error('HTTP 502: bad gateway', 'Text generation error', {});
        app.emit('generation_ended');

        assert.deepEqual(rec.plays, [`${EXT_URL}/audio/success/voice.mp3`, `${EXT_URL}/audio/error/error_normal.mp3`]);
        assert.equal(rec.toastr.length, 1);
        assert.equal(rec.toastr[0][2].timeOut, 0, '生成相关的错误 toast 应改为常驻');
        assert.equal(rec.toastr[0][2].closeButton, true, '常驻的 toast 应带关闭按钮');
    } finally {
        app.restore();
    }
});

test('从 vertin-tips 升级：旧设置迁入并立刻保存，旧键删除，提示用的是迁移后的音效', async () => {
    const app = await boot({
        label: 'migrate',
        settings: { 'vertin-tips': { soundEnabled: true, flashTabEnabled: false, volume: 0.9, successSound: 'okay.mp3', errorSound: 'error.mp3' } },
    });
    try {
        const s = app.rec.container[NAME];
        assert.ok(s, '新设置的槽位应已建立');
        assert.equal(s.successSound, 'okay.mp3');
        assert.equal(s.errorSound, 'error.mp3');
        assert.equal(s.volume, 0.9);
        assert.equal(s.flashTabEnabled, false);
        assert.equal('vertin-tips' in app.rec.container, false, '旧键应删除');
        assert.ok(app.rec.saves >= 1, '迁移后应立刻保存一次');
        assert.deepEqual(app.rec.errors, []);

        app.emit('generation_started');
        app.emit('generation_ended');
        assert.deepEqual(app.rec.plays, [`${EXT_URL}/audio/success/okay.mp3`]);
    } finally {
        app.restore();
    }
});

test('设置早已加载完、事件不会再触发：立即初始化，不等 3 秒兜底', async () => {
    const t0 = Date.now();
    const app = await boot({
        label: 'preloaded',
        fireSettingsEvent: false,
        settings: { [NAME]: { soundEnabled: true, successSound: 'okay.mp3' } },
    });
    try {
        const elapsed = Date.now() - t0;
        assert.ok(elapsed < 1500, `设置已就绪时应立即完成初始化，实际用了 ${elapsed}ms`);
        assert.ok(app.html.includes('回复通知器 Reply Notifier'), '设置面板没有挂上');
        assert.equal(app.rec.container[NAME].successSound, 'okay.mp3', '已有设置不应被改写');
    } finally {
        app.restore();
    }
});

test('IndexedDB 不可用：初始化照常完成，只警告一句', async () => {
    const app = await boot({ label: 'noidb', withIDB: false });
    try {
        assert.deepEqual(app.rec.errors, []);
        assert.ok(app.html.includes('回复通知器 Reply Notifier'), 'IndexedDB 挂了面板也要能挂上');
        assert.ok(app.rec.warns.some((w) => w.includes('IndexedDB')), '应有一条提到 IndexedDB 的警告');
    } finally {
        app.restore();
    }
});

test('旧扩展还装着时：它用默认值把旧键造回来，也不会覆盖已迁移的设置', async () => {
    // 第一次加载：从 vertin-tips 迁入用户的选择
    const settings = {
        'vertin-tips': { soundEnabled: true, flashTabEnabled: false, volume: 0.9, successSound: 'okay.mp3', errorSound: 'error.mp3' },
    };
    const first = await boot({ label: 'legacy1', settings });
    first.restore();
    assert.equal(settings[NAME].successSound, 'okay.mp3');

    // 下一次页面加载：旧 vertin-tips 仍装着，它发现旧键没了，就按自己的默认值重建
    settings['vertin-tips'] = { soundEnabled: true, flashTabEnabled: true, volume: 0.5, successSound: 'voice.mp3', errorSound: 'error_normal.mp3' };
    const second = await boot({ label: 'legacy2', settings });
    try {
        assert.equal(settings[NAME].successSound, 'okay.mp3', '第二次加载不得拿复活的旧键覆盖已迁移的设置');
        assert.equal(settings[NAME].flashTabEnabled, false);
        assert.equal(settings[NAME].volume, 0.9);
        assert.equal(settings[NAME].errorSound, 'error.mp3');
        assert.equal('vertin-tips' in settings, false, '复活的旧键应再次清掉');
        assert.ok(second.rec.saves >= 1, '清掉复活的旧键后应保存');
    } finally {
        second.restore();
    }
});

test('自定义音效只迁移一次：删掉的旧音效不会在下次加载时从旧库复活', async () => {
    const oldSound = { id: 'old-1', kind: 'success', type: 'idb', name: '旧音效.mp3', data: new Blob(['x']) };
    const backing = new Map([['vertin-tips', { stores: new Map([['audios', new Map([['old-1', oldSound]])]]) }]]);

    const first = await boot({ label: 'idb1', idbBacking: backing });
    first.restore();
    const newStore = backing.get(NAME).stores.get('audios');
    assert.ok(newStore.has('old-1'), '首次加载应把旧库里的自定义音效迁过来');

    // 用户在新扩展里删掉了这条
    newStore.delete('old-1');
    const second = await boot({ label: 'idb2', idbBacking: backing });
    try {
        assert.equal(newStore.has('old-1'), false, '已删除的旧音效不该在下次加载时复活');
    } finally {
        second.restore();
    }
});
