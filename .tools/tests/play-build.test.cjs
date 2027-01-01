const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

function fixture(t) {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'Creator 项目 '));
    t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
    const script = path.join(__dirname, '../google-play/create-build.cjs');
    const base = {
        __version__: '1.3.9', platform: 'google-play', name: 'Sample', buildPath: 'C:\\Local\\output',
        startScene: 'second', scenes: [{ uuid: 'first' }, { uuid: 'second', url: 'db://assets/Main.scene' }],
        bundleConfigs: [{ name: 'textures', compressionType: 'merge_all_json' }],
        packages: {
            'google-play': {
                packageName: 'org.sample.app', apiLevel: 33, appABIs: ['arm64-v8a'],
                orientation: { landscapeLeft: true }, googleBilling: true, playGames: true,
                keystorePath: 'C:\\Local\\release.jks', keystorePassword: 'sensitive', alias: 'sensitive',
                keyAlias: 'sensitive', keyPassword: 'sensitive', sdkPath: '/opt/sdk',
            },
            'build-extension': { useProductServer: true, custom: 'project' },
            plugin: { enabled: true, signingConfig: { key: 'sensitive' }, RELEASE_STORE_PASSWORD: 'sensitive' },
        },
    };
    const run = (mode, out = 'preset.json') => spawnSync(process.execPath, [script, mode, 'base.json', out], {
        cwd, encoding: 'utf8', windowsHide: true,
    });
    const save = (text = JSON.stringify(base)) => fs.writeFileSync(path.join(cwd, 'base.json'), text);
    const read = file => fs.readFileSync(path.join(cwd, file), 'utf8');
    return { base, run, read, save, cwd };
}

test('各模式沿用项目入口、分包与插件，自行选择构建开关并清除本机签名配置', t => {
    const { base, run, read, save } = fixture(t);
    save();
    for (const mode of ['debug', 'internal', 'release']) {
        const output = mode + '.json';
        const result = run(mode, output);
        assert.equal(result.status, 0, result.stderr);
        const text = read(output);
        assert.doesNotMatch(text + result.stdout + result.stderr, /sensitive|Local|\/opt\/sdk/);
        const config = JSON.parse(text);
        assert.equal(config.outputName, mode === 'debug' ? 'google-play' : 'google-play-' + mode);
        assert.equal(config.buildPath, 'project://build');
        assert.equal(config.debug, mode === 'debug');
        for (const key of ['__version__', 'platform', 'name', 'startScene', 'scenes', 'bundleConfigs']) {
            assert.deepEqual(config[key], base[key]);
        }
        assert.deepEqual(config.packages['google-play'], {
            packageName: 'org.sample.app', apiLevel: 36, appABIs: ['arm64-v8a'], orientation: { landscapeLeft: true },
            googleBilling: false, playGames: false, appBundle: mode !== 'debug', useDebugKeystore: mode !== 'release',
        });
        assert.deepEqual(config.packages['build-extension'], {
            useProductServer: true, custom: 'project', useProductAds: mode === 'release', useDebugTool: mode === 'debug',
        });
        assert.deepEqual(config.packages.plugin, { enabled: true });
    }
    assert.deepEqual(JSON.parse(read('base.json')), base);
});

test('保留更高 API，缺少扩展时使用安全默认值，拒绝覆盖输入或已有输出', t => {
    const { base, run, read, save } = fixture(t);
    base.packages['google-play'].apiLevel = 37;
    delete base.packages['build-extension'];
    save();
    assert.equal(run('internal').status, 0);
    const text = read('preset.json');
    const { packages } = JSON.parse(text);
    assert.equal(packages['google-play'].apiLevel, 37);
    assert.equal(packages['build-extension'].useProductServer, false);
    assert.equal(run('debug').status, 1);
    assert.equal(run('debug', 'base.json').status, 1);
    assert.equal(read('preset.json'), text);
    assert.equal(read('base.json'), JSON.stringify(base));
});

test('拒绝不完整的导出、未知本机路径及错误模式，错误消息不复述输入内容', t => {
    const { base, run, save, cwd } = fixture(t);
    for (const data of [{ platform: 'web-mobile' }, { startScene: 'missing' }, { packages: {} },
        { packages: { 'google-play': { packageName: 'invalid name' } } }, { extra: '/home/sensitive/build' }]) {
        save(JSON.stringify({ ...base, ...data }));
        const result = run('internal');
        assert.equal(result.status, 1);
        assert.doesNotMatch(result.stderr, /sensitive/);
    }
    save();
    assert.equal(run('unknown').status, 1);
    save('{"password":"sensitive",}');
    const result = run('release');
    assert.equal(result.status, 1);
    assert.doesNotMatch(result.stderr, /sensitive/);
    assert.deepEqual(fs.readdirSync(cwd), ['base.json']);
});
