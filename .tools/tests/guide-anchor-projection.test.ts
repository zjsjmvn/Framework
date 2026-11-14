import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import * as vm from "node:vm";
import * as ts from "typescript";

/** 仅替换 Cocos 数学与节点依赖，运行真实锚点及 padding 归一化代码。 */
class TestRect {
    public constructor(public x: number, public y: number, public width: number, public height: number) {}
}

class TestTransform {
    public worldRect = new TestRect(2, 3, 10, 6);
    public conversions = 0;
    public getBoundingBoxToWorld(): TestRect { return this.worldRect; }
    public convertToNodeSpaceAR(point: any): any { this.conversions++; return { x: point.x - 40, y: point.y - 70, z: 0 }; }
}

class TestNode {
    public isValid = true;
    public activeInHierarchy = true;
    public worldPosition = { x: 0, y: 0, z: 0 };
    public transform: TestTransform | null = new TestTransform();
    public getComponent(Type: unknown): TestTransform | null { return Type === TestTransform ? this.transform : null; }
}

/** 模拟引擎投影依赖缓存矩阵，只有 update 后才消费本帧镜头姿态。 */
class TestCamera {
    public isValid = true;
    public node = new TestNode();
    public x = 100;
    public y = 200;
    public scaleX = 2;
    public scaleY = 3;
    public crossX = -1;
    public crossY = 1;
    public updates = 0;
    public calls: any[] = [];
    private cachedX = 0;
    private cachedY = 0;
    private cachedScaleX = 1;
    private cachedScaleY = 1;
    public camera: { update: () => void } | null = { update: () => {
        this.updates++; this.cachedX = this.x; this.cachedY = this.y;
        this.cachedScaleX = this.scaleX; this.cachedScaleY = this.scaleY;
    } };
    public convertToUINode(point: any, overlay: TestNode): any {
        this.calls.push({ point: { ...point }, overlay });
        return { x: point.x * this.cachedScaleX + point.y * this.crossX + this.cachedX,
            y: point.x * this.crossY + point.y * this.cachedScaleY + this.cachedY, z: 0 };
    }
}

const registrations: any[] = [];
const guideDirectory = path.resolve(__dirname, "../../core/guide-next");
const cache = new Map<string, any>();
function load(name: string): any {
    if (cache.has(name)) return cache.get(name);
    const filename = path.join(guideDirectory, `${name}.ts`);
    const transformed = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
        fileName: filename, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, experimentalDecorators: true }, reportDiagnostics: true,
    });
    assert.equal(transformed.diagnostics?.length ?? 0, 0, "锚点源码应通过 TypeScript 转译诊断");
    const localModule = { exports: {} as any };
    const requireDependency = (dependency: string): any => {
        if (dependency === "cc") return { Component: class { public enabled = true; }, Node: TestNode, Camera: TestCamera,
            UITransform: TestTransform, Rect: TestRect, v3: (x: number, y: number, z: number) => ({ x, y, z }),
            isValid: (value: any) => Boolean(value && value.isValid !== false),
            _decorator: { ccclass: () => (Type: any) => Type, property: () => () => {} } };
        if (dependency === "./guide-anchor-registry") return { GuideAnchorRegistry: { instance: {
            register: (anchor: any) => registrations.push(anchor), unregister: (anchor: any) => registrations.push(anchor),
        } } };
        if (dependency === "./guide-types") return load("guide-types");
        throw new Error(`锚点投影测试缺少依赖：${dependency}`);
    };
    vm.runInNewContext(transformed.outputText, { exports: localModule.exports, module: localModule, require: requireDependency });
    cache.set(name, localModule.exports);
    return localModule.exports;
}

const { GuideAnchor } = load("guide-anchor");
function createAnchor(): any {
    const anchor = new GuideAnchor();
    anchor.node = new TestNode();
    anchor.guideId = "测试投影目标";
    return anchor;
}
function assertRect(rect: TestRect, expected: number[]): void {
    assert.deepEqual([rect.x, rect.y, rect.width, rect.height], expected);
}

const overlay = new TestNode();
const projected = createAnchor();
projected.node.worldPosition.z = 17;
const camera = new TestCamera();
projected.setSourceCamera(camera);
const first = projected.getSnapshot(overlay);
assert.ok(first);
assertRect(first.rectInOverlay, [95, 211, 26, 28]);
assertRect(first.worldRect, [2, 3, 10, 6]);
assert.equal(camera.calls.length, 4, "四个世界角点都须通过指定来源相机转换");
assert.equal(camera.updates, 1, "每次投影快照先更新一次相机矩阵");
assert.ok(camera.calls.every(call => call.overlay === overlay), "投影须直接进入当前遮罩的局部坐标");
assert.ok(camera.calls.every(call => call.point.z === 17), "四角须保留真实目标深度，不得强制投到世界零平面");
assert.deepEqual(camera.calls.map(call => [call.point.x, call.point.y]), [[2, 3], [12, 3], [2, 9], [12, 9]]);
assert.equal(overlay.transform!.conversions, 0, "camera 返回值已是遮罩局部坐标，不得重复转换");

projected.paddingLeft = 5; projected.paddingRight = 7; projected.paddingTop = 11; projected.paddingBottom = 13;
assertRect(projected.getSnapshot(overlay).rectInOverlay, [90, 198, 38, 52]);
assertRect(projected.getSnapshot(overlay, { left: 1, right: 2, top: 3, bottom: 4 }).rectInOverlay, [94, 207, 29, 35]);
camera.x += 25; camera.y -= 30; camera.scaleX = 4;
assertRect(projected.getSnapshot(overlay, {}).rectInOverlay, [124, 181, 46, 28]);
assert.equal(camera.updates, 4, "镜头移动及缩放后即时重投影，不沿用旧矩阵或旧矩形");

const ordinary = createAnchor();
assertRect(ordinary.getSnapshot(overlay).rectInOverlay, [-38, -67, 10, 6]);
ordinary.paddingLeft = 2; ordinary.paddingBottom = 3;
assertRect(ordinary.getSnapshot(overlay).rectInOverlay, [-40, -70, 12, 9]);
projected.setSourceCamera(null);
assertRect(projected.getSnapshot(overlay, {}).rectInOverlay, [-38, -67, 10, 6]);

projected.setSourceCamera(camera);
projected.onDisable(); projected.onEnable();
assertRect(projected.getSnapshot(overlay, {}).rectInOverlay, [124, 181, 46, 28]);
assert.equal(projected.sourceCamera, camera, "同场景目标隐藏后重启用保留已绑定相机");
camera.isValid = false;
assert.equal(projected.isAvailable(), false);
assert.equal(projected.sourceCamera, null, "失效相机引用须释放");
assert.equal(projected.getSnapshot(overlay), null);
assert.equal(projected.getSnapshot(overlay), null, "后续帧也不得静默退回未投影世界坐标");
projected.setSourceCamera(null);
assert.ok(projected.getSnapshot(overlay), "业务显式取消来源相机后才恢复普通 UI");

const nodeInvalid = new TestCamera(); nodeInvalid.node.isValid = false;
projected.setSourceCamera(nodeInvalid);
assert.equal(projected.getSnapshot(overlay), null);
assert.equal(projected.sourceCamera, null);
const missingRenderer = new TestCamera(); missingRenderer.camera = null;
projected.setSourceCamera(missingRenderer);
assert.equal(projected.getSnapshot(overlay), null, "相机尚无底层渲染实例时不能生成错误的零坐标快照");
const nonFinite = new TestCamera(); nonFinite.x = Number.NaN;
projected.setSourceCamera(nonFinite);
assert.equal(projected.getSnapshot(overlay), null, "无效投影坐标不能成为触摸或绘制矩形");
projected.setSourceCamera(new TestCamera());
projected.onDestroy();
assert.equal(projected.sourceCamera, null, "销毁时解除相机引用");
assert.equal(projected.getSnapshot(overlay), null, "销毁后不得改用普通世界坐标");
console.log("guide-anchor-projection.test.ts 已通过：四角投影、实时镜头、普通 UI、padding 与失效释放");
