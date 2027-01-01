const fs = require('node:fs');
const path = require('node:path');

const tasks = {
    debug: ['Google Play', 'google-play'],
    internal: ['Play Internal', 'google-play-internal'],
    release: ['Play Release', 'google-play-release'],
};

// Creator 和插件都可能导出本机签名信息。未识别的绝对路径要求先在源任务中处理。
function portableField(key, value) {
    const field = key.replace(/[-_]/g, '').toLowerCase();
    if (field === 'usedebugkeystore' && typeof value === 'boolean') return value;
    if (/keystore|password|passwd|passphrase|signing|privatekey|secret|credential/.test(field)
        || /(?:storefile|keyalias|pwd|token|xxteakey|encryptkey|sdkpath|ndkpath|jdkpath|javahome)$/.test(field)) return;
    if (typeof value === 'string' && (path.win32.isAbsolute(value) || /^(?:file:|~[\\/])|-----BEGIN .*PRIVATE KEY-----/i.test(value))) {
        throw new Error('配置含本机路径或私钥，请先从基础配置中移除。');
    }
    return value;
}

function createBuild(mode, base) {
    const play = base?.packages?.['google-play'];
    if (base?.platform !== 'google-play' || typeof play?.packageName !== 'string'
        || !/^[a-zA-Z]\w*(?:\.[a-zA-Z]\w*)+$/.test(play.packageName)) {
        throw new Error('请导出已设置有效 packageName 的 Creator Google Play 任务。');
    }
    if (typeof base.startScene !== 'string' || !base.startScene || !Array.isArray(base.scenes)
        || !base.scenes.some(scene => scene?.uuid === base.startScene)) {
        throw new Error('startScene 必须对应 scenes 中的场景 UUID。');
    }
    const [taskName, outputName] = tasks[mode];
    const debug = mode === 'debug';
    const extension = base.packages['build-extension'];
    const apiLevel = Number(play.apiLevel ?? 36);
    if (!Number.isSafeInteger(apiLevel) || apiLevel <= 0) throw new Error('apiLevel 应为正整数。');
    return {
        ...base, taskName, outputName, debug, buildPath: 'project://build',
        packages: {
            ...base.packages,
            'google-play': {
                ...play, alias: undefined, apiLevel: Math.max(36, apiLevel), appBundle: !debug,
                googleBilling: false, playGames: false, useDebugKeystore: mode !== 'release',
            },
            'build-extension': {
                ...extension, useProductAds: mode === 'release',
                useProductServer: extension?.useProductServer === true, useDebugTool: debug,
            },
        },
    };
}

function main(args) {
    const [mode, input, output] = args;
    if (args.length !== 3 || !Object.hasOwn(tasks, mode)) {
        throw new Error('用法：node create-build.cjs <debug|internal|release> <base.json> <out.json>');
    }
    const text = fs.readFileSync(input, 'utf8').replace(/^\uFEFF/, '');
    let base;
    try { base = JSON.parse(text); }
    catch { throw new Error('基础配置不是有效的 JSON。'); }
    const json = JSON.stringify(createBuild(mode, base), portableField, 2);
    fs.writeFileSync(output, json + '\n', { flag: 'wx' });
}

try { main(process.argv.slice(2)); }
catch (error) {
    console.error(error.code === 'EEXIST' ? '目标文件已存在，请使用新文件名。' : error.message);
    process.exitCode = 1;
}
