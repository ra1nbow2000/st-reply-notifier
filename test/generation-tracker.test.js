// 生成状态机测试——两个历史事故（设置竞态、HEAD 探测）所在的编排层，
// 此前只能上真酒馆手动验，现在 eventSource fake + notifyFn 注入后 Node 直测。
// 时间窗语义（卡片 3 拆分的三个常量）在此锁死。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGenerationTracker } from '../src/notifier.js';
import { REASON_SUCCESS, REASON_ERROR, REPORT_DEDUP_MS, STOP_ERROR_RECENCY_MS, ENDED_ERROR_RECENCY_MS } from '../src/constants.js';

// fake 事件总线：收集 handler，测试手动触发（ST 的 eventSource 只是 on/emit 语义）
function fakeBus() {
    const handlers = {};
    return {
        on(name, fn) { (handlers[name] ||= []).push(fn); },
        emit(name) { (handlers[name] || []).forEach((fn) => fn()); },
    };
}

// 事件枚举名（与 ST events.js 一致）
const ET = { GENERATION_STARTED: 's', GENERATION_STOPPED: 'p', GENERATION_ENDED: 'e' };

/** 造一个注入了 notify 收集器的 tracker */
function makeTracker() {
    const notified = [];
    const bus = fakeBus();
    const tracker = createGenerationTracker({
        eventSource: bus,
        event_types: ET,
        notifyFn: (reason) => notified.push(reason),
    });
    return { tracker, bus, notified };
}

test('正常生成：开始→结束 → 恰好一次成功提示', () => {
    const { tracker, bus, notified } = makeTracker();
    bus.emit(ET.GENERATION_STARTED);
    bus.emit(ET.GENERATION_ENDED);
    assert.deepEqual(notified, [REASON_SUCCESS]);
    assert.equal(tracker.reportError(), false, '结束后非生成期上报不提示');
});

test('生成中失败：上报触发错误提示；1 秒窗内重复上报去重', () => {
    const { tracker, bus, notified } = makeTracker();
    bus.emit(ET.GENERATION_STARTED);

    assert.equal(tracker.reportError(), true, '首次上报触发提示');
    assert.equal(tracker.reportError(), false, `REPORT_DEDUP_MS(${REPORT_DEDUP_MS}ms) 窗内重复被吞`);
    assert.equal(tracker.reportError(), false);
    assert.deepEqual(notified, [REASON_ERROR], '去重后只提示一次');

    bus.emit(ET.GENERATION_ENDED);
    assert.deepEqual(notified, [REASON_ERROR], '失败后的结束不再补成功音');
});

test('错误导致的自动停止（停止归类窗内）：不重复提示', () => {
    const { tracker, bus, notified } = makeTracker();
    bus.emit(ET.GENERATION_STARTED);
    tracker.reportError();
    // STOP_ERROR_RECENCY_MS 窗内的停止 = 错误拖的，wasStoppedOrError 保留
    bus.emit(ET.GENERATION_STOPPED);
    assert.deepEqual(notified, [REASON_ERROR], '只提示错误那一次，停止不另提示');
});

test('纯手动停止：不提示，也不污染下一次生成', () => {
    const { tracker, bus, notified } = makeTracker();
    bus.emit(ET.GENERATION_STARTED);
    bus.emit(ET.GENERATION_STOPPED);
    assert.deepEqual(notified, [], '手动停止零提示（12-14 定案）');

    // 停止后重新生成成功 → 正常提示（上一轮手动停止不残留）
    bus.emit(ET.GENERATION_STARTED);
    bus.emit(ET.GENERATION_ENDED);
    assert.deepEqual(notified, [REASON_SUCCESS]);
});

test('启动清零：生成前的旧错误不压制本次成功（12-14 Q4 定案）', () => {
    const { tracker, bus, notified } = makeTracker();
    // 非生成期先来一个错误（如页面加载时的无关 API 报错）
    tracker.reportError();
    // 立刻开始生成并成功结束——旧错误在 STARTED 时被清零
    bus.emit(ET.GENERATION_STARTED);
    bus.emit(ET.GENERATION_ENDED);
    assert.deepEqual(notified, [REASON_SUCCESS], '旧错误已被 STARTED 清零，成功音照播');
});

test('错误后 2 秒内结束：ENDED_ERROR_RECENCY_MS 压制成功音', () => {
    const { tracker, bus, notified } = makeTracker();
    bus.emit(ET.GENERATION_STARTED);
    tracker.reportError();
    // 状态位还在（wasStoppedOrError），结束不该报成功
    bus.emit(ET.GENERATION_ENDED);
    assert.deepEqual(notified, [REASON_ERROR]);
    assert.ok(ENDED_ERROR_RECENCY_MS > STOP_ERROR_RECENCY_MS, '结束判错窗宽于停止归类窗（语义独立可调）');
});
