import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import * as vm from "node:vm";
import * as ts from "typescript";

const guideDirectory = path.resolve(__dirname, "../../core/guide-next");

/** 让测试精确控制目标查询与步骤回调返回的时机。 */
function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void; reject: (error: Error) => void } {
    let resolve!: (value: T) => void;
    let reject!: (error: Error) => void;
    const promise = new Promise<T>((resolvePromise, rejectPromise) => { resolve = resolvePromise; reject = rejectPromise; });
    return { promise, resolve, reject };
}

async function settle(): Promise<void> {
    for (let index = 0; index < 40; index++) await Promise.resolve();
}

/** 原生计时器替身，验证资源清理且不使用墙钟等待。 */
class TestClock {
    private nextTimer = 0;
    private now = 0;
    private readonly timers = new Map<number, { callback: () => void; due: number }>();
    public readonly setTimeout = (callback: () => void, delay = 0): number => {
        const timer = ++this.nextTimer;
        this.timers.set(timer, { callback, due: this.now + delay });
        return timer;
    };
    public readonly clearTimeout = (timer: number): void => { this.timers.delete(timer); };
    public get pendingTimerCount(): number { return this.timers.size; }
    public async advance(milliseconds: number): Promise<void> {
        const target = this.now + milliseconds;
        for (;;) {
            const next = [...this.timers].filter(([, timer]) => timer.due <= target)
                .sort((left, right) => left[1].due - right[1].due)[0];
            if (!next) break;
            this.now = next[1].due;
            this.timers.delete(next[0]);
            next[1].callback();
            await settle();
        }
        this.now = target;
    }
}

/** 只替换 Cocos 和外部资源，真实执行运行器、配置默认值与类型枚举。 */
function createHarness(stepOverrides: Record<string, any> = {}, flowOverrides: Record<string, any> = {}, useRealRegistry = false): any {
    const clock = new TestClock();
    const shown: string[] = [];
    const completedText: string[] = [];
    const saved: any[] = [];
    const stops: string[] = [];
    const diagnostics: unknown[][] = [];
    const listeners = new Map<string, Set<(value?: unknown) => void>>();
    const anchors = new Map<string, any>();
    const pendingAnchor = deferred<any>();
    const resolvedTargets: string[] = [];
    let completeCount = 0;
    let disposeCount = 0;
    let touchInstallCount = 0;
    let waitCount = 0;
    let touchHandler: any = null;
    const transform = { convertToNodeSpaceAR: (point: any) => point };
    const overlay = {
        node: { getComponent: () => transform },
        showStep: (step: any) => { shown.push(step.id); },
        showCompleteText: (step: any) => { completedText.push(step.id); },
        clearStep: () => { touchHandler = null; },
        dispose: () => { disposeCount++; },
        setTouchHandler: (handler: any) => { touchHandler = handler; if (handler) touchInstallCount++; },
    };
    const eventBus = {
        on: (name: string, listener: (value?: unknown) => void) => {
            let callbacks = listeners.get(name);
            if (!callbacks) { callbacks = new Set(); listeners.set(name, callbacks); }
            callbacks.add(listener);
        },
        off: (name: string, listener: (value?: unknown) => void) => { listeners.get(name)?.delete(listener); },
        emit: (name: string, value?: unknown) => { [...(listeners.get(name) ?? [])].forEach(listener => listener(value)); },
    };
    const sandbox = vm.createContext({
        setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout,
        console: { log: () => {}, warn: (...values: unknown[]) => diagnostics.push(values), error: (...values: unknown[]) => diagnostics.push(values) },
    });
    const cocos = {
        isValid: (value: any) => !!value && value.isValid !== false,
        UITransform: class {},
        v3: (x: number, y: number, z: number) => ({ x, y, z, toVec2: () => ({ x, y }) }),
        Vec2: { distance: (left: any, right: any) => Math.hypot(left.x - right.x, left.y - right.y) },
    };
    const modules = new Map<string, any>();
    const load = (name: string): any => {
        const existing = modules.get(name);
        if (existing) return existing;
        const filename = path.join(guideDirectory, `${name}.ts`);
        const module = { exports: {} as any };
        modules.set(name, module.exports);
        const transformed = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
            fileName: filename, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }, reportDiagnostics: true,
        });
        assert.equal(transformed.diagnostics?.length ?? 0, 0, "实际引导源码应通过转译诊断");
        const requireDependency = (dependency: string): any => {
            if (dependency === "cc") return cocos;
            if (dependency === "./guide-anchor-registry") return useRealRegistry ? load("guide-anchor-registry") : { GuideAnchorRegistry: { instance: {} } };
            if (dependency === "./guide-storage") return { GuideLocalStorage: class {} };
            if (dependency === "./guide-event-bus") return { GuideEventBus: class {} };
            if (["./guide-types", "./guide-flow-utils"].includes(dependency)) return load(dependency.slice(2));
            throw new Error(`运行器行为测试缺少依赖：${dependency}`);
        };
        const execute = vm.runInContext(`(function(exports, require, module) {\n${transformed.outputText}\n})`, sandbox, { filename });
        execute(module.exports, requireDependency, module);
        return module.exports;
    };
    const { GuideRunner } = load("guide-runner");
    const anchorRegistry = useRealRegistry ? new (load("guide-anchor-registry").GuideAnchorRegistry)() : {
        resolve: (id: string) => { resolvedTargets.push(id); return anchors.get(id) ?? null; },
        waitFor: () => { waitCount++; return pendingAnchor.promise; },
    };
    const flow = {
        guideId: "测试停止竞态", version: 1,
        steps: [{ id: "first", kind: "waitEvent", eventName: "done", timeout: 10, ...stepOverrides }],
        ...flowOverrides,
    };
    const runner = new GuideRunner(flow, overlay, {
        storage: { loadProgress: () => null, saveProgress: (progress: any) => saved.push(progress) },
        eventBus, anchorRegistry,
        onStop: (reason: string) => stops.push(reason), onComplete: () => { completeCount++; },
    });
    return {
        runner, clock, shown, completedText, saved, stops, diagnostics, anchors, anchorRegistry, pendingAnchor, resolvedTargets,
        get completeCount(): number { return completeCount; },
        get disposeCount(): number { return disposeCount; },
        get touchInstallCount(): number { return touchInstallCount; },
        get waitCount(): number { return waitCount; },
        get listenerCount(): number { return [...listeners.values()].reduce((sum, callbacks) => sum + callbacks.size, 0); },
        emit: eventBus.emit,
        touch: (x: number, y: number): any => touchHandler?.onTouchEnd({ getUILocation: () => ({ x, y }) }),
    };
}

function assertStopped(harness: any): void {
    assert.equal(harness.runner.isRunning, false, "停止后运行器不应继续运行");
    assert.equal(harness.runner.currentStepIndex, -1, "停止收尾后不应保留当前步骤");
    assert.deepEqual(harness.saved, [], "主动停止不能保存完成进度");
    assert.deepEqual(harness.stops, ["测试停止"], "停止回调应只执行一次并保留原因");
    assert.equal(harness.completeCount, 0, "停止不能当作整条引导完成");
    assert.equal(harness.disposeCount, 1, "停止后应释放遮罩");
    assert.equal(harness.clock.pendingTimerCount, 0, "收尾后不应遗留步骤计时器");
    assert.equal(harness.listenerCount, 0, "收尾后不应遗留步骤事件监听");
    assert.deepEqual(harness.diagnostics, [], "主动停止不应误报目标缺失或步骤失败");
}

async function testImmediateStop(): Promise<void> {
    const harness = createHarness();
    const running = harness.runner.start();
    harness.runner.stop("测试停止");
    await running;
    assert.deepEqual(harness.shown, [], "启动后立即停止，异步步骤不得继续显示遮罩");
    assertStopped(harness);
}

async function testStopWhileResolvingTargets(): Promise<void> {
    for (const result of [null, { getSnapshot: () => { throw new Error("停止后不应取目标快照"); } }, new Error("停止后的旧目标查询失败")]) {
        const harness = createHarness({ targets: ["first-target", "second-target"], targetMissPolicy: "wait" });
        const running = harness.runner.start();
        await settle();
        assert.equal(harness.waitCount, 1, "应等待第一个尚未出现的目标");
        harness.runner.stop("测试停止");
        if (result instanceof Error) harness.pendingAnchor.reject(result);
        else harness.pendingAnchor.resolve(result);
        await running;
        assert.deepEqual(harness.resolvedTargets, ["first-target"], "停止后不应继续解析后续目标");
        assert.deepEqual(harness.shown, [], "目标等待结束后不应重新显示已停止的步骤");
        assertStopped(harness);
    }
}

async function testStopLegacyRegistryNeverResolves(): Promise<void> {
    const harness = createHarness({ target: "missing", targetMissPolicy: "wait" });
    const running = harness.runner.start();
    await settle();
    harness.runner.stop("测试停止");
    await settle();
    assertStopped(harness);
    await running;
}

async function testStopDuringLifecycleCallback(): Promise<void> {
    for (const phase of ["canStart", "onEnter", "verify", "onComplete"]) {
        for (const rejects of [false, true]) {
            const callback = deferred<any>();
            const calls: string[] = [];
            const harness = createHarness({
                canStart: () => { calls.push("canStart"); return phase === "canStart" ? callback.promise : true; },
                onEnter: () => { calls.push("onEnter"); return phase === "onEnter" ? callback.promise : undefined; },
                verify: () => { calls.push("verify"); return phase === "verify" ? callback.promise : true; },
                onComplete: () => { calls.push("onComplete"); return phase === "onComplete" ? callback.promise : undefined; },
                finishDelay: 2,
            });
            const running = harness.runner.start();
            await settle();
            if (["verify", "onComplete"].includes(phase)) { harness.emit("done"); await settle(); }
            assert.equal(calls[calls.length - 1], phase, `应停在 ${phase} 的异步等待中`);
            const callsBeforeStop = [...calls];
            harness.runner.stop("测试停止");
            if (rejects) callback.reject(new Error("测试晚返回的错误"));
            else callback.resolve(false);
            await running;
            assert.deepEqual(calls, callsBeforeStop, `${phase} 返回后不得执行后续生命周期回调`);
            if (["canStart", "onEnter"].includes(phase)) assert.deepEqual(harness.shown, [], "启动前置回调返回后不能继续显示步骤");
            if (phase !== "onComplete") assert.deepEqual(harness.completedText, [], "停止后不能显示步骤完成文本");
            assertStopped(harness);
        }
    }
}

async function testStopDuringDelays(): Promise<void> {
    for (const phase of ["beforeDelay", "finishDelay"]) {
        const calls: string[] = [];
        const harness = createHarness({
            [phase]: 2,
            onEnter: () => { calls.push("onEnter"); },
            onComplete: () => { calls.push("onComplete"); },
        });
        const running = harness.runner.start();
        await settle();
        if (phase === "finishDelay") { harness.emit("done"); await settle(); }
        assert.equal(harness.clock.pendingTimerCount, 1, "应处于真实延迟等待中");
        const callsBeforeStop = [...calls];
        harness.runner.stop("测试停止");
        assert.equal(harness.clock.pendingTimerCount, 0, "停止必须立即取消自己创建的前置或完成延迟计时器");
        await settle();
        await running;
        assert.deepEqual(calls, callsBeforeStop, "延迟返回后不能继续进入或完成步骤");
        if (phase === "beforeDelay") assert.deepEqual(harness.shown, [], "进入前延迟结束后不能显示已停止的步骤");
        assertStopped(harness);
    }
}

/** 使用真实注册表，不主动完成目标查询，也不快进等待超时。 */
async function testStopDuringRealTargetWait(): Promise<void> {
    const harness = createHarness({ target: "late-target", targetMissPolicy: "wait", waitTargetTimeout: 12 }, {}, true);
    const existingAnchor = { guideId: "existing", node: {}, isAvailable: () => true };
    harness.anchorRegistry.register(existingAnchor);
    let otherWaiterResolved = false;
    const otherWaiter = harness.anchorRegistry.waitFor("late-target", 20).then((anchor: any) => { otherWaiterResolved = true; return anchor; });
    const running = harness.runner.start();
    await settle();
    assert.equal(harness.clock.pendingTimerCount, 2, "运行器和独立等待者各自安装目标超时");
    harness.runner.stop("测试停止");
    assert.equal(harness.clock.pendingTimerCount, 1, "stop 立即清理自己的目标超时，保留其他等待者");
    await settle();
    assert.equal(harness.disposeCount, 1, "不快进 12 秒也应立即收掉有效旧遮罩");
    assert.equal(harness.runner.currentStepIndex, -1, "不等目标出现即可完成停止收尾");
    assert.equal(otherWaiterResolved, false, "取消自己不能提前完成其他等待者");
    assert.equal(harness.anchorRegistry.resolve("existing"), existingAnchor, "停止不能清空共享注册表");
    const lateAnchor = { guideId: "late-target", node: {}, isAvailable: () => true,
        getSnapshot: () => { throw new Error("晚到目标不能唤醒已停止的运行器"); } };
    harness.anchorRegistry.register(lateAnchor);
    assert.equal(await otherWaiter, lateAnchor, "同目标的其他等待者仍应收到正常注册结果");
    await running;
    assert.deepEqual(harness.shown, [], "晚到目标不得显示已停止的步骤");
    assertStopped(harness);
}

async function testRealTargetWaitNormalAndTimeout(): Promise<void> {
    const harness = createHarness({ target: "button", targetMissPolicy: "wait", kind: "tap", waitTargetTimeout: 12 }, {}, true);
    const running = harness.runner.start();
    await settle();
    harness.anchorRegistry.register({ guideId: "button", node: {}, isAvailable: () => true,
        getSnapshot: () => ({ passThrough: true, rectInOverlay: { contains: (point: any) => point.x <= 10 } }) });
    await settle();
    assert.equal(harness.touch(20, 0), true, "真实注册表正常等待完成后，目标外触摸仍应拦截");
    assert.equal(harness.touch(5, 0), false, "真实注册表正常等待完成后，目标点击仍可透传");
    await harness.clock.advance(0);
    await running;
    assert.equal(harness.completeCount, 1, "真实目标出现后保持正常完成行为");
    assert.equal(harness.clock.pendingTimerCount, 0, "目标成功解析与流程完成均应清理自己的计时器");

    const missing = createHarness({ target: "missing", targetMissPolicy: "wait", waitTargetTimeout: 12 }, {}, true);
    const missingRun = missing.runner.start();
    const rejected = assert.rejects(missingRun, (error: Error) => error.message.includes("target missing"));
    await settle();
    await missing.clock.advance(12000);
    await rejected;
    assert.equal(missing.clock.pendingTimerCount, 0, "真实目标等待超时后不应残留定时器");
    assert.equal(missing.disposeCount, 1, "真实目标等待超时仍按失败语义释放遮罩");
    assert.equal(missing.stops.length, 0, "真实目标等待超时不能改为主动停止");
    assert.equal(missing.diagnostics.length, 1, "真实目标等待超时仍保留错误诊断");
}

async function testStopWithInstalledWaiter(): Promise<void> {
    for (const kind of ["waitEvent", "waitSeconds", "tap"]) {
        const calls: string[] = [];
        const harness = createHarness({ kind, seconds: 2, target: "button", verify: () => { calls.push("verify"); return true; },
            onComplete: () => { calls.push("onComplete"); }, finishDelay: 2 });
        harness.anchors.set("button", { getSnapshot: () => ({ passThrough: false, rectInOverlay: { contains: () => true } }) });
        const running = harness.runner.start();
        await settle();
        assert.deepEqual(harness.shown, ["first"], "应先正常显示等待中的步骤");
        assert.ok(harness.clock.pendingTimerCount > 0, "等待步骤应安装超时计时器");
        if (kind === "tap") assert.equal(harness.touchInstallCount, 1, "点击步骤应安装触摸处理器");
        if (kind === "waitEvent") assert.equal(harness.listenerCount, 1, "事件步骤应安装事件监听");
        harness.runner.stop("测试停止");
        await running;
        await harness.clock.advance(20000);
        harness.emit("done");
        assert.deepEqual(calls, [], "取消等待不能继续执行校验、完成回调或完成延迟");
        assert.deepEqual(harness.completedText, [], "取消等待不能显示完成文本");
        assertStopped(harness);
    }
}

async function testNormalCompletionAndFailure(): Promise<void> {
    const calls: string[] = [];
    const harness = createHarness({ verify: () => { calls.push("verify"); return true; },
        onComplete: () => { calls.push("onComplete"); }, finishDelay: 2 });
    const running = harness.runner.start();
    await settle();
    harness.emit("done");
    await settle();
    assert.deepEqual(calls, ["verify", "onComplete"], "未停止时保持校验与完成回调顺序");
    assert.deepEqual(harness.completedText, ["first"], "正常完成应显示完成文本");
    assert.equal(harness.saved.length, 0, "完成延迟结束前不能保存步骤进度");
    await harness.clock.advance(2000);
    await running;
    assert.deepEqual(harness.saved.map((progress: any) => [progress.completedStepIndex, progress.completed]), [[0, false], [0, true]], "正常完成应保存单步和整条流程进度");
    assert.equal(harness.completeCount, 1, "正常完成应触发流程完成回调");
    assert.equal(harness.disposeCount, 1, "正常完成应释放遮罩");
    assert.equal(harness.clock.pendingTimerCount, 0, "正常完成应清理计时器");

    for (const failure of ["verify", "timeout", "target"]) {
        const failed = createHarness(failure === "verify" ? { verify: () => false } : failure === "target" ? { target: "missing" } : {});
        const failedRun = failed.runner.start();
        const rejected = assert.rejects(failedRun, error => (error as Error).message.includes(failure === "target" ? "target missing" : failure));
        await settle();
        if (failure === "verify") failed.emit("done");
        if (failure === "timeout") await failed.clock.advance(10000);
        await rejected;
        assert.equal(failed.disposeCount, 1, "真实失败仍应释放遮罩");
        assert.deepEqual(failed.saved, [], "真实失败不能保存完成进度");
        assert.equal(failed.completeCount, 0, "真实失败不能触发完成回调");
        assert.equal(failed.stops.length, 0, "真实失败不能改为主动停止语义");
        assert.equal(failed.diagnostics.length, 1, "真实失败仍应保留失败诊断");
    }
}

async function testTargetPoliciesAndTouch(): Promise<void> {
    const skipped = createHarness({ target: "missing", targetMissPolicy: "skipStep" });
    await skipped.runner.start();
    assert.deepEqual(skipped.shown, [], "缺失目标的 SkipStep 应保持跳过行为");
    assert.equal(skipped.completeCount, 1, "合法跳过仍可完成流程");
    const waited = createHarness({ target: "button", targetMissPolicy: "wait", kind: "tap" });
    const running = waited.runner.start();
    await settle();
    waited.pendingAnchor.resolve({ getSnapshot: () => ({ passThrough: true, rectInOverlay: { contains: (point: any) => point.x <= 10 } }) });
    await settle();
    assert.equal(waited.touch(20, 0), true, "目标外触摸应拦截");
    assert.equal(waited.touch(5, 0), false, "透传锚点应把点击放行给真实按钮");
    await waited.clock.advance(0);
    await running;
    assert.equal(waited.completeCount, 1, "Wait 目标出现后点击仍能正常完成");
}

async function main(): Promise<void> {
    await testImmediateStop();
    await testStopWhileResolvingTargets();
    await testStopLegacyRegistryNeverResolves();
    await testStopDuringRealTargetWait();
    await testRealTargetWaitNormalAndTimeout();
    await testStopDuringLifecycleCallback();
    await testStopDuringDelays();
    await testStopWithInstalledWaiter();
    await testNormalCompletionAndFailure();
    await testTargetPoliciesAndTouch();
    console.log("guide-runner-cancellation.test.ts 已通过：异步停止、资源清理、正常完成及失败语义");
}

main().catch(error => { console.error(error); process.exitCode = 1; });
