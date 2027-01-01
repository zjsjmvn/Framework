const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const frameworkRoot = path.resolve(__dirname, '..');
const runtimeDirectories = ['runtime', 'cocos', 'core', 'libs'];
const relative = file => path.relative(frameworkRoot, file).replaceAll(path.sep, '/');
const inside = file => runtimeDirectories.some(directory => {
    const root = path.join(frameworkRoot, directory);
    return file === root || file.startsWith(root + path.sep);
});

function resolveLocal(from, specifier) {
    const base = path.resolve(path.dirname(from), specifier);
    const candidates = [base, ...['.ts', '.tsx', '.js', '.d.ts'].map(extension => base + extension),
        ...['index.ts', 'index.js'].map(name => path.join(base, name))];
    const resolved = candidates.find(file => fs.existsSync(file) && fs.statSync(file).isFile());
    if (!resolved || !inside(resolved)) throw new Error(`${relative(from)}：依赖缺失或越出框架源码 ${specifier}`);
    let current = frameworkRoot;
    for (const segment of path.relative(frameworkRoot, resolved).split(path.sep)) {
        if (!fs.readdirSync(current).includes(segment)) throw new Error(`${relative(from)}：依赖路径大小写不一致 ${specifier}`);
        current = path.join(current, segment);
    }
    return resolved;
}

function specifiers(source) {
    // 仅用于声明的宿主依赖也会让另一个游戏无法完成类型检查。
    const values = source.referencedFiles.map(reference => reference.fileName);
    if (source.typeReferenceDirectives.length) {
        throw new Error(`${relative(source.fileName)}：框架源码不能依赖宿主提供的外部类型包`);
    }
    function visit(node) {
        if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) &&
            ts.isStringLiteralLike(node.argument.literal)) values.push(node.argument.literal.text);
        if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier) values.push(node.moduleSpecifier.text);
        if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) values.push(node.moduleReference.expression.text);
        if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword
            || ts.isIdentifier(node.expression) && node.expression.text === 'require')) {
            if (node.arguments.length !== 1 || !ts.isStringLiteralLike(node.arguments[0])) {
                throw new Error(`${relative(source.fileName)}：运行时动态模块路径需要显式审查`);
            }
            values.push(node.arguments[0].text);
        }
        ts.forEachChild(node, visit);
    }
    visit(source);
    return values;
}

function scan(options = {}) {
    const root = options.root ?? frameworkRoot;
    if (root !== frameworkRoot) throw new Error('检查器仅检查自身框架目录');
    const graph = new Map();
    function read(file) {
        if (graph.has(file)) return graph.get(file);
        const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.ES2020, true);
        if (!file.endsWith('.d.ts') && file.endsWith('.ts')) {
            const compiled = ts.transpileModule(source.text, { fileName: file, reportDiagnostics: true,
                compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, experimentalDecorators: true } });
            const errors = (compiled.diagnostics ?? []).filter(diagnostic => diagnostic.category === ts.DiagnosticCategory.Error);
            if (errors.length) throw new Error(`${relative(file)}：TypeScript 转译失败 ${errors.map(error => ts.flattenDiagnosticMessageText(error.messageText, '\n')).join('; ')}`);
        }
        const dependencies = specifiers(source).map(specifier => {
            if (specifier === 'cc' || specifier === 'cc/env') return specifier;
            if (!specifier.startsWith('.')) throw new Error(`${relative(file)}：运行时不允许引入宿主或 Node 模块 ${specifier}`);
            return resolveLocal(file, specifier);
        });
        graph.set(file, dependencies);
        return dependencies;
    }
    function walk(directory) {
        for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
            if (entry.name.startsWith('.')) continue;
            const file = path.join(directory, entry.name);
            if (entry.isDirectory()) walk(file);
            else if (/\.(ts|js)$/.test(entry.name) && !entry.name.endsWith('.d.ts')) read(file);
        }
    }
    runtimeDirectories.forEach(directory => walk(path.join(frameworkRoot, directory)));
    function closure(entry, predicate) {
        const visited = new Set();
        function visit(file) {
            if (visited.has(file)) return;
            visited.add(file);
            for (const dependency of read(file)) {
                if (!predicate(dependency)) throw new Error(`${relative(entry)}：依赖闭包越界 ${dependency.startsWith(frameworkRoot) ? relative(dependency) : dependency}`);
                if (dependency !== 'cc' && dependency !== 'cc/env') visit(dependency);
            }
        }
        visit(entry);
        return visited.size;
    }
    const runtimeCount = closure(path.join(frameworkRoot, 'runtime/index.ts'), dependency => dependency !== 'cc' && dependency !== 'cc/env'
        && !relative(dependency).startsWith('cocos/'));
    const cocosCount = closure(path.join(frameworkRoot, 'cocos/index.ts'), dependency => dependency === 'cc' || dependency === 'cc/env'
        || !/core\/services\/(?:ads\/providers|platforms)\//.test(relative(dependency)));
    // 平台客户端由宿主注入 JSB 桥，测试和其他宿主无需加载引擎。
    closure(path.join(frameworkRoot, 'core/services/platforms/google-play/google-play-client.ts'),
        dependency => dependency !== 'cc' && dependency !== 'cc/env' && !relative(dependency).startsWith('cocos/'));
    return { sources: graph.size, runtimeCount, cocosCount };
}

module.exports = { scan, resolveLocal, specifiers };
if (require.main === module) {
    const result = scan();
    console.log(`依赖检查通过：${result.sources} 份源码；纯逻辑闭包 ${result.runtimeCount} 份；Cocos 闭包 ${result.cocosCount} 份。`);
}
