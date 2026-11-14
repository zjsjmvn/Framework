const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
// 优先使用框架独立依赖，也允许由宿主根 node_modules 提供工具链。
const ts = require('node:module').createRequire(path.resolve(__dirname, '../.tools/package.json'))('typescript');

// 只在测试中转译源码；纯树无需 Cocos，组件使用最小生命周期替身。
const directory = path.resolve(__dirname, '../core/ui/red-dot');
const modules = new Map();
class Component {
    constructor() {
        this.enabledInHierarchy = true;
        this.opacity = { opacity: 255 };
        this.node = { getComponent: () => this.opacity };
    }
}
const cocos = {
    Component, UIOpacity: class {}, Enum: value => value, log() {},
    _decorator: { ccclass: () => value => value, property: () => () => {}, requireComponent: () => value => value },
};
function load(file) {
    if (modules.has(file)) return modules.get(file).exports;
    const module = { exports: {} };
    modules.set(file, module);
    const source = fs.readFileSync(file, 'utf8');
    const compiled = ts.transpileModule(source, { compilerOptions: {
        module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, experimentalDecorators: true,
    } }).outputText;
    vm.runInNewContext(compiled, {
        module, exports: module.exports, console,
        require: name => name === 'cc' ? cocos : load(path.resolve(path.dirname(file), name + '.ts')),
    }, { filename: file });
    return module.exports;
}
const RedDotTree = load(path.join(directory, 'red-dot-tree.ts')).default;
const RedDotManager = load(path.join(directory, 'red-dot-manager.ts')).default;
const RedDotComponent = load(path.join(directory, 'red-dot-component.ts')).default;

test('叶值差量传播至全部祖先，不遍历宽树的兄弟节点', () => {
    const tree = new RedDotTree();
    for (let index = 0; index < 1000; index++) tree.addPath('Home_Equipment_Item' + index);
    const equipment = tree.getTreeNode('Home_Equipment');
    equipment.childrenMap.values = () => { throw new Error('不应遍历兄弟节点'); };
    equipment.childrenMap.forEach = () => { throw new Error('不应遍历兄弟节点'); };
    tree.changeValue('Home_Equipment_Item31', 2);
    tree.changeValue('Home_Equipment_Item70', 3);
    assert.equal(equipment.value, 5);
    assert.equal(tree.getValue('Home'), 5);
    assert.equal(tree.root.value, 5);
    tree.addValue('Home_Equipment_Item31', -1);
    assert.equal(tree.root.value, 4);
    assert.equal(tree.getTreeNode('Home_Equipment_Item31').parent, equipment);
});

test('所有祖先更新完毕后再派发叶通知，批处理仅派发最终状态', () => {
    const tree = new RedDotTree();
    const leaf = [], totals = [], snapshots = [];
    tree.subscribe('Home_CheckIn', value => {
        leaf.push(value);
        snapshots.push([tree.getValue('Home'), tree.getValue('Home_Tier', false)]);
    });
    tree.subscribe('Home', value => totals.push(value));
    const result = tree.batch(() => {
        tree.changeValue('Home_CheckIn', 1);
        tree.batch(() => tree.changeValue('Home_CheckIn', 2));
        tree.changeValue('Home_Tier', 4);
        assert.deepEqual(leaf, [0]);
        return '已完成';
    });
    assert.equal(result, '已完成');
    assert.deepEqual(leaf, [0, 2]);
    assert.deepEqual(totals, [0, 6]);
    assert.deepEqual(snapshots, [[0, 0], [6, 4]]);
    tree.changeValue('Home_CheckIn', 2);
    tree.batch(() => { tree.changeValue('Home_CheckIn', 1); tree.changeValue('Home_CheckIn', 2); });
    assert.deepEqual(leaf, [0, 2]);
    assert.deepEqual(totals, [0, 6]);
});

test('订阅立即回放零值和当前值，同路径多订阅独立解绑', () => {
    const tree = new RedDotTree();
    const first = [], second = [];
    const stopFirst = tree.addPathAndBindListener('Home_CheckIn', value => first.push(value));
    tree.changeValue('Home_CheckIn', 1);
    const stopSecond = tree.bindListenerToPath('Home_CheckIn', value => second.push(value));
    stopFirst(); stopFirst();
    tree.changeValue('Home_CheckIn', 0);
    assert.deepEqual(first, [0, 1]);
    assert.deepEqual(second, [1, 0]);
    stopSecond();
    const shared = [];
    const listener = value => shared.push(value);
    const stopOne = tree.subscribe('Home_CheckIn', listener);
    tree.subscribe('Home_CheckIn', listener);
    stopOne();
    tree.changeValue('Home_CheckIn', 3);
    assert.deepEqual(shared, [0, 0, 3]);
});

test('通知期间解绑后续监听安全，回调重入可继续推进且不会递归派发', () => {
    const tree = new RedDotTree();
    const first = [], second = [];
    let stopSecond = () => {};
    let inCallback = false;
    tree.subscribe('Home_CheckIn', value => {
        assert.equal(inCallback, false);
        inCallback = true;
        first.push(value);
        if (value === 1) { stopSecond(); tree.changeValue('Home_CheckIn', 2); }
        inCallback = false;
    });
    stopSecond = tree.subscribe('Home_CheckIn', value => second.push(value));
    tree.changeValue('Home_CheckIn', 1);
    assert.deepEqual(first, [0, 1, 2]);
    assert.deepEqual(second, [0]);
    assert.equal(tree.getValue('Home'), 2);
});

test('监听与异常处理器抛错均不破坏树及其余监听', () => {
    const failures = [], values = [];
    const tree = new RedDotTree({ onListenerError: (error, path) => { failures.push([error.message, path]); throw error; } });
    tree.subscribe('Home_CheckIn', () => { throw new Error('故意抛错'); });
    tree.subscribe('Home_CheckIn', value => values.push(value));
    tree.changeValue('Home_CheckIn', 1);
    assert.equal(tree.getValue('Home'), 1);
    assert.equal(tree.root.value, 1);
    assert.deepEqual(values, [0, 1]);
    assert.equal(failures.length, 2);
    assert.deepEqual(failures[1], ['故意抛错', 'Home_CheckIn']);
});

test('批处理业务回调抛错仍派发已完成的一致状态', () => {
    const tree = new RedDotTree();
    const values = [];
    tree.subscribe('Home', value => values.push(value));
    assert.throws(() => tree.batch(() => { tree.changeValue('Home_CheckIn', 2); throw new Error('操作失败'); }), /操作失败/);
    assert.equal(tree.root.value, 2);
    assert.deepEqual(values, [0, 2]);
    tree.changeValue('Home_CheckIn', 3);
    assert.deepEqual(values, [0, 2, 3]);
});

test('动态节点归零回收后重新设置正值，原订阅仍有效', () => {
    const tree = new RedDotTree();
    const dynamic = 'Home_' + tree.dynamicRedDotNodeFlag + 'Item';
    const values = [];
    const stop = tree.subscribe(dynamic, value => values.push(value));
    tree.changeValue(dynamic, 1);
    tree.changeValue(dynamic, 0);
    assert.equal(tree.hasTreeNode(dynamic), false);
    assert.equal(tree.getValue('Home'), 0);
    tree.changeValue(dynamic, 2);
    assert.deepEqual(values, [0, 1, 0, 2]);
    stop();
    tree.changeValue(dynamic, 0);
    tree.changeValue(dynamic, 1);
    assert.deepEqual(values, [0, 1, 0, 2]);
});

test('动态父节点递归清理无孤立索引，批处理内重新创建仅通知一次最终值', () => {
    const tree = new RedDotTree();
    const branch = 'Home_' + tree.dynamicRedDotNodeFlag + 'Item';
    const leaf = branch + '_Claim';
    const values = [];
    tree.subscribe(leaf, value => values.push(value));
    tree.addPath(branch + '_Empty');
    tree.changeValue(leaf, 1);
    tree.batch(() => { tree.changeValue(leaf, 0); tree.changeValue(leaf, 3); });
    assert.deepEqual(values, [0, 1, 3]);
    assert.equal(tree.hasTreeNode(branch + '_Empty'), false);
    tree.changeValue(leaf, 0);
    assert.equal(tree.hasTreeNode(branch), false);
    assert.equal(tree.hasTreeNode(leaf), false);
    assert.equal(tree.root.value, 0);
});

test('主动清理非零动态子树同步归零祖先和全部后代', () => {
    const tree = new RedDotTree();
    const branch = 'Home_' + tree.dynamicRedDotNodeFlag + 'Item';
    const values = [];
    tree.subscribe(branch + '_Claim', value => values.push(value));
    tree.changeValue(branch + '_Claim', 2);
    tree.changeValue(branch + '_Other', 1);
    tree.clean(branch);
    assert.equal(tree.root.value, 0);
    assert.equal(tree.getValue('Home'), 0);
    assert.equal(tree.hasTreeNode(branch + '_Other'), false);
    assert.deepEqual(values, [0, 2, 0]);
    tree.changeValue(branch + '_Claim', 1);
    assert.deepEqual(values, [0, 2, 0, 1]);
});

test('非法路径、非法值、非叶写入和总量溢出明确拒绝且聚合不变', () => {
    const tree = new RedDotTree();
    for (const invalid of ['', '_A', 'A_', 'A__B', ' A', 'A_ B', null]) {
        assert.throws(() => tree.changeValue(invalid, 1), /红点路径/);
    }
    for (const value of [-1, 0.5, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1]) {
        assert.throws(() => tree.changeValue('Home_CheckIn', value), /红点值/);
    }
    tree.changeValue('Home_CheckIn', 2);
    assert.throws(() => tree.changeValue('Home', 3), /非叶节点/);
    assert.throws(() => tree.addPath('Home_CheckIn_Child'), /非零叶节点/);
    assert.throws(() => tree.addValue('Home_CheckIn', -3), /红点值/);
    assert.equal(tree.getValue('Home'), 2);
    tree.changeValue('Home_CheckIn', Number.MAX_SAFE_INTEGER);
    assert.throws(() => tree.changeValue('Home_Tier', 1), /红点值/);
    assert.equal(tree.getValue('Home_Tier'), 0);
    assert.equal(tree.root.value, Number.MAX_SAFE_INTEGER);
});

test('自定义分隔符应用于索引与层级，已有路径后不能修改', () => {
    const tree = new RedDotTree();
    tree.splitChar = '/';
    tree.changeValue('Home/CheckIn', 2);
    assert.equal(tree.getValue('Home'), 2);
    assert.equal(tree.getTreeNode('Home/CheckIn').fullPath, 'Home/CheckIn');
    assert.throws(() => { tree.splitChar = '_'; }, /不能修改分隔符/);
});

test('reset 保留静态路径与订阅，clear 完全释放且旧解绑不影响新订阅', () => {
    const tree = new RedDotTree();
    const values = [], replacement = [];
    const oldStop = tree.subscribe('Home_CheckIn', value => values.push(value));
    tree.changeValue('Home_CheckIn', 2);
    tree.reset();
    assert.equal(tree.hasTreeNode('Home_CheckIn'), true);
    assert.deepEqual(values, [0, 2, 0]);
    tree.changeValue('Home_CheckIn', 1);
    tree.clear();
    assert.equal(tree.root.value, 0);
    assert.equal(tree.root.childrenMap.size, 0);
    assert.equal(tree.hasTreeNode('Home_CheckIn'), false);
    tree.subscribe('Home_CheckIn', value => replacement.push(value));
    oldStop();
    tree.changeValue('Home_CheckIn', 3);
    assert.deepEqual(values, [0, 2, 0, 1]);
    assert.deepEqual(replacement, [0, 3]);
});

test('回调中 clear 后新订阅不接收旧会话尚未派发的通知', () => {
    const tree = new RedDotTree();
    const values = [];
    tree.subscribe('Home_CheckIn', value => {
        if (value !== 1) return;
        tree.clear();
        tree.subscribe('Home', current => values.push(current));
    });
    tree.changeValue('Home_CheckIn', 1);
    assert.deepEqual(values, [0]);
    assert.equal(tree.root.value, 0);
});

test('Manager 保持单例入口，组件启停和销毁只影响自己的订阅', () => {
    const manager = RedDotManager.instance;
    manager.clear();
    assert.equal(new RedDotManager(), manager);
    const first = new RedDotComponent();
    const second = new RedDotComponent();
    first._path = second._path = 'Home_CheckIn';
    first.onLoad(); second.onLoad(); first.onEnable(); second.onEnable();
    assert.equal(first.opacity.opacity, 0);
    manager.changeValue('Home_CheckIn', 1);
    assert.equal(first.opacity.opacity, 255);
    assert.equal(second.opacity.opacity, 255);
    first.enabledInHierarchy = false; first.onDisable(); first.onDestroy();
    manager.changeValue('Home_CheckIn', 0);
    assert.equal(second.opacity.opacity, 0);
    first.enabledInHierarchy = true; first.onEnable();
    assert.equal(first.opacity.opacity, 0);
    manager.changeValue('Home_CheckIn', 2);
    assert.equal(first.opacity.opacity, 255);
    assert.equal(second.opacity.opacity, 255);
    first.onDestroy(); second.onDestroy(); manager.clear();
});

test('组件切路径立即清理旧显示，空模板路径安全且禁用期间不订阅', () => {
    const manager = RedDotManager.instance;
    manager.clear();
    const component = new RedDotComponent();
    component.onLoad(); component.onEnable();
    manager.changeValue('Home_CheckIn', 1);
    component.setStaticPath('Home_CheckIn');
    assert.equal(component.opacity.opacity, 255);
    component.setStaticPath('Home_Tier');
    assert.equal(component.opacity.opacity, 0);
    manager.changeValue('Home_CheckIn', 2);
    assert.equal(component.opacity.opacity, 0);
    component.enabledInHierarchy = false; component.onDisable();
    component.setStaticPath('Home_CheckIn');
    assert.equal(component.opacity.opacity, 0);
    component.enabledInHierarchy = true; component.onEnable();
    assert.equal(component.opacity.opacity, 255);
    assert.throws(() => component.setDynamicPath('Home_Tier'), /类型不一致/);
    assert.equal(component._path, 'Home_CheckIn');
    component.onDestroy(); manager.clear();
});
