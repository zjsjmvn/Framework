"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const { spawnSync } = require("node:child_process");
const { compressUuid, exportThorBindings, generateThorBindingRegion, replaceUikillerRegion } = require("../thor/thor-bind-exporter");

function createProject() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "thor-bind-含空格 "));
    const scripts = path.join(root, "assets/scripts");
    const scenes = path.join(root, "assets/scenes");
    fs.mkdirSync(scripts, { recursive: true });
    fs.mkdirSync(scenes, { recursive: true });
    const rootUuid = "b7ea432d-2d36-4172-8bb3-ecca5319b353";
    const childUuid = "31cc0cf9-f9d7-41b5-9947-c992ccbb6027";
    const script = path.join(scripts, "root.ts");
    fs.writeFileSync(script, '@ccclass("RootRuntimeName") export class RootView extends Thor {\n    //#region uikiller\n    public node: Node;\n    //#endregion\n}\n');
    fs.writeFileSync(script + ".meta", JSON.stringify({ uuid: rootUuid }));
    fs.writeFileSync(path.join(scripts, "child.ts"), '@ccclass("ChildView") export class ChildView extends Thor {}');
    fs.writeFileSync(path.join(scripts, "child.ts.meta"), JSON.stringify({ uuid: childUuid }));
    const node = (name, children = [], components = []) => ({ __type__: "cc.Node", _name: name,
        _children: children.map(__id__ => ({ __id__ })), _components: components.map(__id__ => ({ __id__ })) });
    const component = __type__ => ({ __type__ });
    const objects = [
        node("Root", [1, 3, 4, 6, 7], [8, 9]),
        node("Panel", [2], [10]),
        node("_Action$1", [], [11, 12]),
        node("Bad Name"),
        node("_Child", [5], [13]),
        node("_Private", [], [14]),
        node("NewGenerated"),
        node("_name"),
        component("cc.UITransform"),
        component(compressUuid(rootUuid)),
        component("cc.Label"),
        component("cc.UITransform"),
        component("cc.Button"),
        component(compressUuid(childUuid)),
        component("cc.Label"),
    ];
    const asset = path.join(scenes, "example.scene");
    fs.writeFileSync(asset, JSON.stringify(objects));
    return { root, asset, script };
}

test("从真实元数据导出组件名、编号节点与嵌套 Thor 所有权", () => {
    const project = createProject();
    try {
        const snapshot = path.join(project.root, "output/snapshot");
        fs.mkdirSync(snapshot, { recursive: true });
        fs.writeFileSync(path.join(snapshot, "old.ts"), '@ccclass("OldChild") export class OldChild extends Thor {}');
        fs.copyFileSync(path.join(project.root, "assets/scripts/child.ts.meta"), path.join(snapshot, "old.ts.meta"));
        const region = generateThorBindingRegion({ projectRoot: project.root, assetPath: project.asset, nodeName: "Root", componentName: "RootRuntimeName" });
        assert.match(region, /\$RootRuntimeName: RootView/);
        assert.match(region, /Panel: Node & \{ \$Label: Label/);
        assert.match(region, /public _Action1: Node & \{ \$UITransform: UITransform, \$Button: Button \}/);
        assert.match(region, /_Child: Node & \{ \$ChildView: ChildView \}/);
        for (const hidden of ["_Private", "Bad Name", "NewGenerated", "_name", "OldChild"]) assert.ok(!region.includes(hidden));
        assert.throws(() => generateThorBindingRegion({ projectRoot: project.root, assetPath: project.asset, nodeName: "Root", componentName: "MissingView" }));
    } finally { fs.rmSync(project.root, { recursive: true, force: true }); }
});

test("写回限定到既有区域，重复导出不改变脚本", () => {
    const project = createProject();
    try {
        const options = { projectRoot: project.root, assetPath: project.asset, nodeName: "Root", scriptPath: project.script, write: true };
        assert.equal(exportThorBindings(options).changed, true);
        assert.equal(exportThorBindings(options).changed, false);
        assert.match(fs.readFileSync(project.script, "utf8"), /\$RootRuntimeName: RootView/);
        assert.throws(() => replaceUikillerRegion("export class Empty {}", "replacement"), /uikiller/i);
    } finally { fs.rmSync(project.root, { recursive: true, force: true }); }
});

test("CLI 从当前宿主工程工作目录导出，支持中文及空格路径", () => {
    const project = createProject();
    try {
        const result = spawnSync(process.execPath, [path.resolve(__dirname, "../thor/export-thor-bindings.js"),
            "--asset", path.relative(project.root, project.asset), "--node", "Root"], { cwd: project.root, encoding: "utf8", windowsHide: true });
        assert.equal(result.status, 0, result.stderr);
        assert.match(result.stdout, /\$RootRuntimeName: RootView/);
        assert.equal(fs.readFileSync(project.script, "utf8").includes("public node: Node;"), true, "默认输出不能改写脚本");
    } finally { fs.rmSync(project.root, { recursive: true, force: true }); }
});
