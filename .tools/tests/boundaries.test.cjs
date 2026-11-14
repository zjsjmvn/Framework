const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');
const { resolveLocal, specifiers } = require('../check-boundaries.cjs');

test('边界检查覆盖导入、转导出和动态模块，跳过注释及普通字符串', () => {
    const source = ts.createSourceFile('示例.ts', `
        // import X from '错误的注释模块';
        const text = "require('普通字符串')";
        import type { T } from './types';
        export { T } from './types';
        import('./lazy');
        require('./legacy');
    `, ts.ScriptTarget.ES2020, true);
    assert.deepEqual(specifiers(source), ['./types', './types', './lazy', './legacy']);
    assert.throws(() => specifiers(ts.createSourceFile('动态.ts', 'import(variablePath)', ts.ScriptTarget.ES2020, true)), /显式审查/);
});

test('边界检查拒绝宿主源码、缺失模块和跨平台大小写差异', () => {
    const entry = path.resolve(__dirname, '../../runtime/index.ts');
    assert.throws(() => resolveLocal(entry, '../../../../../../package.json'), /越出框架|依赖缺失/);
    assert.throws(() => resolveLocal(entry, './不存在'), /依赖缺失/);
    assert.throws(() => resolveLocal(entry, '../libs/ecs/ECS'), /大小写|依赖缺失/);
});
