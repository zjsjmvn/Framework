const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const test = require('node:test');
const { compareBaseline } = require('../check-cocos-types.cjs');

test('历史类型基线按路径、错误消息与重复数量匹配，不能吸收新错误', () => {
    const known = { file: 'core/旧模块.ts', code: 2339, message: '历史诊断' };
    const baseline = { diagnostics: [{ ...known, count: 1 }] };
    assert.deepEqual(compareBaseline([{ ...known, line: 99 }], baseline), { knownCount: 1, unexpected: [], resolvedCount: 0 });
    assert.equal(compareBaseline([known, known], baseline).unexpected.length, 1);
    assert.equal(compareBaseline([{ ...known, file: 'core/新增模块.ts' }], baseline).unexpected.length, 1);
    assert.equal(compareBaseline([{ ...known, message: '新增诊断' }], baseline).unexpected.length, 1);
    assert.equal(compareBaseline([], baseline).resolvedCount, 1);
});

test('宿主启用 noCheck 时仍检查并拒绝真实的应用语义错误', t => {
    const prefix = path.join(os.tmpdir(), 'cocos-framework-types-');
    const projectRoot = fs.mkdtempSync(prefix);
    t.after(() => {
        assert.ok(path.resolve(projectRoot).startsWith(path.resolve(prefix)));
        fs.rmSync(projectRoot, { recursive: true, force: true });
    });
    fs.mkdirSync(path.join(projectRoot, 'assets'));
    fs.mkdirSync(path.join(projectRoot, 'temp/declarations'), { recursive: true });
    fs.writeFileSync(path.join(projectRoot, 'package.json'), JSON.stringify({ creator: { version: '3.8.8' } }));
    fs.writeFileSync(path.join(projectRoot, 'tsconfig.json'), JSON.stringify({
        compilerOptions: { noCheck: true, types: [] }, include: ['assets/**/*.ts'],
    }));
    // 最小声明夹具只满足宿主就绪检查；错误由真实 TypeScript 语义分析产生。
    fs.writeFileSync(path.join(projectRoot, 'temp/tsconfig.cocos.json'), '{}');
    for (const name of ['cc', 'cc.env', 'jsb', 'cc.custom-macro']) {
        fs.writeFileSync(path.join(projectRoot, 'temp/declarations', name + '.d.ts'), '');
    }
    fs.writeFileSync(path.join(projectRoot, 'assets/invalid.ts'), 'const text: string = 42;\n');

    const result = spawnSync(process.execPath, [path.resolve(__dirname, '../check-cocos-types.cjs'),
        '--project-root', projectRoot, '--json'], { encoding: 'utf8', windowsHide: true });
    assert.equal(result.status, 1, result.stderr);
    const report = JSON.parse(result.stdout);
    assert.equal(report.rootCount, 1);
    assert.equal(report.typecheckPassed, false);
    assert.equal(report.regressionPassed, false);
    assert.ok(report.applicationErrors.some(item => item.file === 'assets/invalid.ts' && item.code === 2322),
        '宿主 noCheck 不能关闭类型回归入口的语义检查');
});
