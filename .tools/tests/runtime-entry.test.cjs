const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

require('ts-node').register({ project: path.resolve(__dirname, '../tsconfig.test.json'), transpileOnly: true });
const { ECS, NumericComponent, NumericType, LCGRandom, RedDotTree, resolveAppBuildEnv } = require('../../runtime');

test('公共纯逻辑入口直接在 Node 中运行实体、数值、随机、红点和构建环境', () => {
    class Health extends ECS.Component {
        constructor() { super(); this.value = 0; }
        init() { this.value = 0; }
    }
    ECS.register('公共入口生命测试')(Health);
    const entity = ECS.createEntity();
    entity.add(Health).value = 5;
    assert.equal(ECS.query(ECS.allOf(Health))[0], entity);
    entity.destroy();
    assert.equal(ECS.query(ECS.allOf(Health)).length, 0);
    ECS.clear();

    const numeric = new NumericComponent();
    numeric.setByKey(NumericType.Base, 100);
    numeric.addByKey(NumericType.BaseAddPercent, 20);
    assert.equal(numeric.final, 120);
    const left = new LCGRandom(9007199254740000);
    const right = new LCGRandom(9007199254740000);
    assert.deepEqual(Array.from({ length: 20 }, () => left.next()), Array.from({ length: 20 }, () => right.next()));

    const tree = new RedDotTree();
    tree.changeValue('主页_奖励', 2);
    assert.equal(tree.getValue('主页'), 2);
    const defaultEnv = { useProductAds: false, useProductServer: false, useDebugTool: true };
    assert.deepEqual(resolveAppBuildEnv({ defaultEnv, injectedEnv: {} }), { env: defaultEnv, source: 'default' });
});
