import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import * as vm from "node:vm";
import * as ts from "typescript";

/** 只替换引擎、资源和动画调度，执行默认遮罩的真实源码。 */
function createHarness(): any {
    const loads: { path: string; callback: (error: Error | null, asset: unknown) => void }[] = [];
    const warnings: unknown[][] = [];
    const starts: TestNode[] = [];
    const stops: TestNode[] = [];
    class TestComponent {
        public node!: TestNode;
        public enabled = true;
        public get isValid(): boolean { return this.node?.isValid !== false; }
    }
    class TestRenderer extends TestComponent {}
    class TestTransform extends TestComponent {
        public width = 0;
        public height = 0;
        public anchorX = 0.5;
        public anchorY = 0.5;
        public setContentSize(width: number, height: number): void { this.width = width; this.height = height; }
    }
    class TestGraphics extends TestRenderer {
        public fills: number[][] = [];
        public outlines: number[][] = [];
        public clear(): void { this.fills = []; this.outlines = []; }
        public fillRect(...values: number[]): void { this.fills.push(values); }
        public roundRect(...values: number[]): void { this.outlines.push(values); }
        public stroke(): void {}
        public fill(): void {}
        public circle(): void {}
    }
    class TestSprite extends TestRenderer { public spriteFrame: unknown = null; }
    class TestLabel extends TestRenderer {
        public static Overflow = { RESIZE_HEIGHT: 1 };
        public static HorizontalAlign = { CENTER: 1 };
        public static VerticalAlign = { CENTER: 1 };
        public string = "";
    }
    class TestNode {
        public static EventType = { TOUCH_START: "start", TOUCH_MOVE: "move", TOUCH_END: "end", TOUCH_CANCEL: "cancel" };
        public readonly children: TestNode[] = [];
        public readonly components: TestComponent[] = [];
        public layer = 7;
        public active = true;
        public isValid = true;
        public destroyedQueued = false;
        public destroyCount = 0;
        public position = { x: 0, y: 0, z: 0 };
        public scale = { x: 1, y: 1, z: 1 };
        public constructor(public name = "") {}
        public addChild(node: TestNode): void { this.children.push(node); }
        public addComponent<T extends TestComponent>(Type: new () => T): T {
            const component = new Type();
            if (component instanceof TestRenderer && this.components.some(item => item instanceof TestRenderer)) {
                throw new Error("同一节点不能挂多个二维渲染组件");
            }
            component.node = this;
            this.components.push(component);
            return component;
        }
        public getComponent<T extends TestComponent>(Type: new () => T): T | null {
            return this.components.find(item => item instanceof Type) as T ?? null;
        }
        public setPosition(x: any, y?: number, z?: number): void {
            this.position = typeof x === "number" ? { x, y: y ?? 0, z: z ?? 0 } : { x: x.x, y: x.y, z: x.z ?? 0 };
        }
        public setScale(x: number, y: number, z: number): void { this.scale = { x, y, z }; }
        public on(): void {}
        public destroy(): void { this.destroyCount++; this.destroyedQueued = true; }
    }
    class TestRect {
        public constructor(public x: number, public y: number, public width: number, public height: number) {}
        public contains(point: { x: number; y: number }): boolean {
            return point.x >= this.x && point.x <= this.x + this.width && point.y >= this.y && point.y <= this.y + this.height;
        }
    }
    class TestTween {
        public constructor(private readonly target?: TestNode) {}
        public to(): this { return this; }
        public delay(): this { return this; }
        public call(): this { return this; }
        public sequence(): this { return this; }
        public repeatForever(): this { return this; }
        public start(): this { if (this.target) starts.push(this.target); return this; }
    }
    const cocos = {
        _decorator: { ccclass: () => (Type: any) => Type, property: () => () => {} },
        Component: TestComponent, Node: TestNode, UITransform: TestTransform, Graphics: TestGraphics,
        Sprite: TestSprite, SpriteFrame: class {}, Label: TestLabel, Rect: TestRect, Color: class { constructor(..._values: unknown[]) {} },
        isValid: (value: any, strict = false) => !!value && value.isValid !== false && !(strict && (value.destroyedQueued || value.node?.destroyedQueued)),
        tween: (target?: TestNode) => new TestTween(target), Tween: { stopAllByTarget: (target: TestNode) => stops.push(target) },
        v2: (x: number, y: number) => ({ x, y }), v3: (x: number, y: number, z = 0) => ({ x, y, z }),
        Vec3: { distance: (left: any, right: any) => Math.hypot(left.x - right.x, left.y - right.y) },
        assetManager: { getBundle: () => ({ load: (assetPath: string, _type: unknown, callback: any) => loads.push({ path: assetPath, callback }) }) },
    };
    const filename = path.resolve(__dirname, "../../core/guide-next/guide-default-overlay.ts");
    const transformed = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
        fileName: filename, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, experimentalDecorators: true }, reportDiagnostics: true,
    });
    assert.equal(transformed.diagnostics?.length ?? 0, 0, "实际遮罩源码应通过转译诊断");
    const module = { exports: {} as any };
    const sandbox = vm.createContext({ console: { warn: (...values: unknown[]) => warnings.push(values) } });
    const execute = vm.runInContext(`(function(exports, require, module) {\n${transformed.outputText}\n})`, sandbox, { filename });
    execute(module.exports, (dependency: string) => {
        if (dependency === "cc") return cocos;
        throw new Error(`遮罩行为测试缺少依赖：${dependency}`);
    }, module);
    const root = new TestNode("Overlay");
    root.addComponent(TestTransform).setContentSize(750, 1667);
    const overlay = new module.exports.GuideDefaultOverlay();
    overlay.node = root;
    return { overlay, root, loads, starts, stops, warnings, Renderer: TestRenderer, Sprite: TestSprite, Graphics: TestGraphics, Transform: TestTransform, Label: TestLabel,
        snapshot: (x: number, y: number, width = 100, height = 80) => ({ rectInOverlay: new TestRect(x, y, width, height) }),
        child: (name: string) => root.children.find(node => node.name === name),
    };
}

function testRenderStructureAndContinuousRefresh(): void {
    const harness = createHarness();
    const { overlay, root, starts, stops, snapshot } = harness;
    const step = { id: "木桩", text: "点击木桩", completeText: "已打爆木桩", fingerOffset: { x: 7, y: -9 } };
    overlay.showStep(step, [snapshot(100, 200)]);
    const finger = harness.child("Finger");
    assert.equal(finger.components.filter((item: any) => item instanceof harness.Renderer).length, 0, "动画父节点不占渲染槽");
    assert.equal(finger.children.length, 2, "图片与默认绘制分别使用独立节点");
    for (const child of finger.children) {
        assert.equal(child.components.filter((item: any) => item instanceof harness.Renderer).length, 1, "每个节点只有一个渲染组件");
        assert.equal(child.layer, root.layer, "子节点继承遮罩层");
    }
    const stopCount = stops.length;
    assert.equal(starts.length, 1, "显示只启动一次手指动画");
    finger.setScale(1.13, 1.13, 1);
    overlay.showCompleteText(step);
    for (let index = 0; index < 30; index++) overlay.refreshTargetLayout(step, [snapshot(-150 + index, 320 + index)]);
    assert.deepEqual(finger.position, { x: -64, y: 380, z: 0 }, "手指跟随最新目标中心及偏移");
    assert.deepEqual(finger.scale, { x: 1.13, y: 1.13, z: 1 }, "布局刷新保持动画缩放相位");
    assert.equal(starts.length, 1, "连续布局刷新不重启动画");
    assert.equal(stops.length, stopCount, "连续布局刷新不停止动画");
    assert.equal(harness.child("Text").getComponent(harness.Label).string, step.completeText, "刷新不能覆盖完成文案");
    const position = { ...finger.position };
    overlay.refreshTargetLayout({ ...step }, [snapshot(0, 0)]);
    assert.deepEqual(finger.position, position, "其它步骤不能刷新当前布局");
    overlay.refreshTargetLayout(step, []);
    assert.equal(finger.active, false, "目标消失时隐藏手指");
    overlay.refreshTargetLayout(step, [snapshot(0, 0)]);
    assert.equal(finger.active, true, "目标恢复时继续原动画");
    root.destroyedQueued = true;
    overlay.refreshTargetLayout(step, [snapshot(300, 300)]);
    assert.deepEqual(finger.position, { x: 57, y: 31, z: 0 }, "延迟销毁状态不得再刷新布局");
    overlay.showStep(step, [snapshot(300, 300)]);
    step.completeText = "迟到完成提示";
    overlay.showCompleteText(step);
    assert.equal(starts.length, 1, "延迟销毁状态不得重新开启动画");
    assert.equal(harness.child("Text").getComponent(harness.Label).string, "已打爆木桩", "延迟销毁状态不得回写完成文案");
}

function testViewportBoundsAndClear(): void {
    const harness = createHarness();
    const { overlay, snapshot } = harness;
    overlay.clearStep();
    overlay.clearStep();
    assert.equal(harness.root.children.length, 0, "清理未构建遮罩不得创建节点");
    const step = { id: "边界", text: "边界提示", textPosition: { x: 9999, y: -9999 } };
    overlay.showStep(step, [snapshot(-10000, -10000)]);
    overlay.refreshTargetLayout(step, [snapshot(10000, 10000)]);
    assert.equal(harness.child("Finger").active, false, "完全屏外目标不得显示手指");
    const text = harness.child("Text");
    const transform = text.getComponent(harness.Transform);
    assert.equal(text.position.x + transform.width / 2 <= 375, true, "文案右边界不越出画布");
    assert.equal(text.position.y - transform.height / 2 >= -833.5, true, "文案下边界不越出画布");
    for (const [x, y, width, height] of harness.child("Mask").getComponent(harness.Graphics).fills) {
        assert.equal(x >= -375 && y >= -833.5 && x + width <= 375 && y + height <= 833.5, true, "屏外目标不得扩大遮罩绘制范围");
    }
    overlay.showStep({ id: "无遮罩", text: "继续", showMask: false }, [snapshot(0, 0)]);
    assert.equal(harness.child("Highlight").getComponent(harness.Graphics).outlines.length, 0, "关闭遮罩时清除上一步边框");
    overlay.dispose();
    const childrenCount = harness.root.children.length;
    overlay.dispose();
    overlay.clearStep();
    overlay.showStep(step, [snapshot(0, 0)]);
    overlay.prepare(step, [snapshot(0, 0)]);
    assert.equal(harness.root.destroyCount, 1, "重复释放只请求一次销毁");
    assert.equal(harness.root.children.length, childrenCount, "释放后的显示与准备不得重建节点");
}

function testDeferredSpriteLoads(): void {
    const harness = createHarness();
    const { overlay, loads, snapshot } = harness;
    const first = { id: "第一步", text: "第一步" };
    overlay.fingerSpritePath = "game_base/A/spriteFrame";
    overlay.showStep(first, [snapshot(0, 0)]);
    overlay.prepare(first, [snapshot(0, 0)]);
    assert.equal(loads.length, 1, "同路径的待处理请求不重复发起");
    const finger = harness.child("Finger");
    const spriteNode = finger.children.find((node: any) => node.name === "FingerSprite");
    const graphicsNode = finger.children.find((node: any) => node.name === "FingerGraphics");
    assert.equal(graphicsNode.active, true, "资源等待期间显示默认手指");
    overlay.clearStep();
    loads[0].callback(null, { id: "旧 A" });
    assert.equal(spriteNode.getComponent(harness.Sprite).spriteFrame, null, "停止后迟到图片不能回写");
    const second = { id: "第二步", text: "第二步" };
    overlay.showStep(second, [snapshot(0, 0)]);
    assert.equal(loads.length, 2, "取消后同路径下一步可以重新加载");
    overlay.fingerSpritePath = "game_base/B/spriteFrame";
    overlay.prepare(second, [snapshot(0, 0)]);
    assert.equal(loads.length, 3, "路径变化发起独立请求");
    const assetB = { id: "B" };
    loads[2].callback(null, assetB);
    loads[1].callback(null, { id: "迟到 A" });
    assert.equal(spriteNode.getComponent(harness.Sprite).spriteFrame, assetB, "旧请求不能覆盖新图片");
    assert.equal(spriteNode.active, true, "图片成功后显示图片子节点");
    assert.equal(graphicsNode.active, false, "图片成功后隐藏绘制子节点");
    overlay.showStep({ id: "第三步", text: "第三步" }, [snapshot(0, 0)]);
    assert.equal(loads.length, 3, "已成功图片可以跨步骤复用");
    overlay.fingerSpritePath = "game_base/失败/spriteFrame";
    overlay.prepare(overlay.currentStep, [snapshot(0, 0)]);
    loads[3].callback(new Error("模拟加载失败"), null);
    assert.equal(spriteNode.active, false, "加载失败隐藏图片子节点");
    assert.equal(graphicsNode.active, true, "加载失败保持默认手指");
    assert.equal(harness.warnings.length, 1, "真实加载失败保留诊断");
    overlay.fingerSpritePath = "game_base/销毁后/spriteFrame";
    overlay.prepare(overlay.currentStep, [snapshot(0, 0)]);
    overlay.dispose();
    loads[4].callback(null, { id: "销毁后迟到" });
    assert.equal(spriteNode.getComponent(harness.Sprite).spriteFrame, null, "释放后迟到图片不得应用");

    const queued = createHarness();
    queued.overlay.fingerSpritePath = "game_base/延迟销毁/spriteFrame";
    queued.overlay.showStep(first, [queued.snapshot(0, 0)]);
    queued.root.destroyedQueued = true;
    queued.loads[0].callback(null, { id: "延迟销毁后迟到" });
    assert.equal(queued.child("Finger").children[0].getComponent(queued.Sprite).spriteFrame, null, "Cocos 延迟销毁前也必须拒绝图片回调");
}

testRenderStructureAndContinuousRefresh();
testViewportBoundsAndClear();
testDeferredSpriteLoads();
console.log("guide-overlay-layout: 真实源码的渲染槽、连续刷新、边界与异步清理验证通过");
