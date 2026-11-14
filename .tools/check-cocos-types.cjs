const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const frameworkRoot = path.resolve(__dirname, '..');
const defaultBaseline = path.join(__dirname, 'cocos-type-baseline.json');
const normalize = value => path.resolve(value).replaceAll('\\', '/').toLowerCase();
const under = (file, directory) => normalize(file).startsWith(normalize(directory) + '/');

function findProjectRoot(start) {
    let current = path.resolve(start);
    for (;;) {
        if (fs.existsSync(path.join(current, 'assets')) && fs.existsSync(path.join(current, 'tsconfig.json'))) return current;
        const parent = path.dirname(current);
        if (parent === current) throw new Error('未找到 Cocos 项目，请传入 --project-root 项目绝对路径。');
        current = parent;
    }
}

function diagnosticKey(diagnostic) {
    return JSON.stringify([diagnostic.file, diagnostic.code, diagnostic.message]);
}

function compareBaseline(diagnostics, baseline) {
    const remaining = new Map(baseline.diagnostics.map(item => [diagnosticKey(item), item.count]));
    const unexpected = [];
    let knownCount = 0;
    for (const diagnostic of diagnostics) {
        const key = diagnosticKey(diagnostic);
        const count = remaining.get(key) ?? 0;
        if (count > 0) { remaining.set(key, count - 1); knownCount++; }
        else unexpected.push(diagnostic);
    }
    const resolvedCount = [...remaining.values()].reduce((sum, count) => sum + count, 0);
    return { knownCount, unexpected, resolvedCount };
}

function collect(projectRoot) {
    const generatedConfig = path.join(projectRoot, 'temp/tsconfig.cocos.json');
    if (!fs.existsSync(generatedConfig)) throw new Error('缺少 Creator 生成声明，请先用 Cocos Creator 3.8.8 打开此项目。');
    for (const name of ['cc', 'cc.env', 'jsb', 'cc.custom-macro']) {
        if (!fs.existsSync(path.join(projectRoot, 'temp/declarations', name + '.d.ts'))) {
            throw new Error('Creator 声明尚未生成完整：' + name);
        }
    }
    const configFile = path.join(projectRoot, 'tsconfig.json');
    const read = ts.readConfigFile(configFile, ts.sys.readFile);
    if (read.error) throw new Error(ts.flattenDiagnosticMessageText(read.error.messageText, '\n'));
    const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, projectRoot);
    const assets = path.join(projectRoot, 'assets');
    const roots = parsed.fileNames.filter(file => under(file, assets)
        && !/\/(?:\.tools|\.tests|node_modules)\//.test(normalize(file)));
    if (!roots.length) throw new Error('类型检查没有找到资产源码，拒绝以空检查报告通过。');
    // 仅检查类型；对齐框架已使用的 BigInt 和现代集合，不生成引擎脚本。
    const options = { ...parsed.options, target: ts.ScriptTarget.ES2020,
        lib: ['lib.es2020.d.ts', 'lib.dom.d.ts'], skipLibCheck: true, noEmit: true, noCheck: false };
    const program = ts.createProgram(roots, options);
    const diagnostics = [...parsed.errors, ...ts.getPreEmitDiagnostics(program)]
        .filter(item => item.category === ts.DiagnosticCategory.Error)
        .map(item => ({
            file: item.file ? path.relative(projectRoot, item.file.fileName).replaceAll('\\', '/') : '<配置>',
            line: item.file ? item.file.getLineAndCharacterOfPosition(item.start ?? 0).line + 1 : 0,
            code: item.code,
            message: ts.flattenDiagnosticMessageText(item.messageText, '\n'),
        }));
    const framework = diagnostics.filter(item => item.file !== '<配置>' && under(path.join(projectRoot, item.file), frameworkRoot))
        .map(item => ({ ...item, file: path.relative(frameworkRoot, path.join(projectRoot, item.file)).replaceAll('\\', '/') }));
    const application = diagnostics.filter(item => item.file !== '<配置>' && !under(path.join(projectRoot, item.file), frameworkRoot));
    const configuration = diagnostics.filter(item => item.file === '<配置>');
    const creatorVersion = JSON.parse(fs.readFileSync(path.join(projectRoot, 'package.json'), 'utf8')).creator?.version;
    return { rootCount: roots.length, diagnostics, framework, application, configuration, creatorVersion,
        compiler: { typescript: ts.version, target: 'ES2020', lib: ['ES2020', 'DOM'],
            strict: options.strict ?? false, skipLibCheck: true, noEmit: true, noCheck: false } };
}

function makeBaseline(result) {
    const groups = new Map();
    for (const item of result.framework) {
        const key = diagnosticKey(item);
        const group = groups.get(key);
        if (group) group.count++;
        else groups.set(key, { file: item.file, code: item.code, message: item.message, firstLine: item.line, count: 1 });
    }
    return { version: 1, description: '已确认的历史框架诊断；仅用于阻止新增错误，不代表完整类型检查通过。',
        creatorVersion: result.creatorVersion, compiler: result.compiler,
        note: '缺少平台 SDK 与全局扩展声明的诊断也如实保留；不注入 any 声明压制它们。升级工具链或修复历史问题后须重新审阅基线。',
        diagnostics: [...groups.values()].sort((left, right) => left.file.localeCompare(right.file) || left.code - right.code || left.message.localeCompare(right.message)) };
}

function main(argv) {
    let start = process.cwd();
    let writeBaseline = false;
    let json = false;
    for (let index = 0; index < argv.length; index++) {
        if (argv[index] === '--project-root' && argv[index + 1]) start = argv[++index];
        else if (argv[index] === '--write-baseline') writeBaseline = true;
        else if (argv[index] === '--json') json = true;
        else throw new Error('未知参数：' + argv[index]);
    }
    const projectRoot = findProjectRoot(start);
    const result = collect(projectRoot);
    if (writeBaseline) {
        if (result.application.length || result.configuration.length) throw new Error('应用或配置仍有类型错误，不能登记为历史框架基线。');
        fs.writeFileSync(defaultBaseline, JSON.stringify(makeBaseline(result), null, 2) + '\n');
    }
    const baseline = JSON.parse(fs.readFileSync(defaultBaseline, 'utf8'));
    if (baseline.creatorVersion !== result.creatorVersion || JSON.stringify(baseline.compiler) !== JSON.stringify(result.compiler)) {
        throw new Error('Creator 版本或类型检查选项与基线不同，请先核实工具链并显式重新审阅基线。');
    }
    const comparison = compareBaseline(result.framework, baseline);
    const report = { typecheckPassed: result.diagnostics.length === 0,
        regressionPassed: result.application.length === 0 && result.configuration.length === 0 && comparison.unexpected.length === 0,
        rootCount: result.rootCount, totalErrors: result.diagnostics.length,
        knownFrameworkErrors: comparison.knownCount, resolvedFrameworkErrors: comparison.resolvedCount,
        newFrameworkErrors: comparison.unexpected, applicationErrors: result.application, configurationErrors: result.configuration };
    if (json) console.log(JSON.stringify(report, null, 2));
    else {
        console.log(`Cocos 类型回归${report.regressionPassed ? '通过' : '失败'}：${report.rootCount} 份资产源码，应用 ${report.applicationErrors.length} 条错误，历史框架 ${report.knownFrameworkErrors} 条，新增框架 ${report.newFrameworkErrors.length} 条。`);
        console.log(report.typecheckPassed ? '完整资产类型检查通过。' : `完整资产类型检查仍有 ${report.totalErrors} 条诊断；基线通过仅表示未新增类型错误。`);
        for (const item of [...report.applicationErrors, ...report.newFrameworkErrors, ...report.configurationErrors]) {
            console.error(`${item.file}:${item.line} TS${item.code} ${item.message}`);
        }
        if (report.resolvedFrameworkErrors) console.log(`已有 ${report.resolvedFrameworkErrors} 条基线诊断消失，可在审阅后更新记录。`);
    }
    if (!report.regressionPassed) process.exitCode = 1;
    return report;
}

module.exports = { collect, compareBaseline, diagnosticKey, makeBaseline, findProjectRoot };
if (require.main === module) {
    try { main(process.argv.slice(2)); }
    catch (error) { console.error(error.message); process.exitCode = 1; }
}
