const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
function run(args, env = process.env) {
    const result = spawnSync(process.execPath, args, { cwd: root, env, stdio: 'inherit', windowsHide: true });
    if (result.error) throw result.error;
    if (result.status !== 0) process.exit(result.status ?? 1);
}

run([path.join(__dirname, 'check-boundaries.cjs')]);
run([require.resolve('typescript/bin/tsc'), '-p', path.join(__dirname, 'tsconfig.runtime.json')]);
const files = fs.readdirSync(path.join(__dirname, 'tests')).sort();
const commonjs = files.filter(name => name.endsWith('.test.cjs')).map(name => path.join(__dirname, 'tests', name));
run(['--test', path.join(root, '.tests/red-dot.test.cjs'), ...commonjs]);
for (const name of files.filter(name => name.endsWith('.test.ts'))) {
    run(['-r', require.resolve('ts-node/register/transpile-only'), path.join(__dirname, 'tests', name)], {
        ...process.env, TS_NODE_PROJECT: path.join(__dirname, 'tsconfig.test.json'),
    });
}
console.log('公共框架独立验证通过。');
