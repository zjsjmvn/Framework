const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const test = require('node:test');

test('Android 商品类型与 SKU 一一对应，未知类型不触发消耗', t => {
    const tool = name => process.env.JAVA_HOME ? path.join(process.env.JAVA_HOME, 'bin', name) : name;
    const cwd = path.join(__dirname, '../google-play');
    const output = mkdtempSync(path.join(tmpdir(), 'play-catalog-'));
    t.after(() => rmSync(output, { force: true, recursive: true }));
    const run = (name, args) => spawnSync(tool(name), args, { cwd, windowsHide: true, encoding: 'utf8' });
    const compile = run('javac', ['-encoding', 'UTF-8', '--release', '8', '-d', output,
        'android/billing/com/cocos/framework/play/PlayProductCatalog.java', 'test/PlayProductCatalogTest.java']);
    if (compile.error?.code === 'ENOENT') return t.skip('未安装 JDK，跳过 Android 商品策略验证');
    assert.equal(compile.status, 0, compile.error?.message ?? compile.stderr);
    const result = run('java', ['-cp', output, 'com.cocos.framework.play.PlayProductCatalogTest']);
    assert.equal(result.status, 0, result.error?.message ?? result.stderr);
});
