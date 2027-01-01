"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");
const ts = require("typescript");

const frameworkRoot = path.resolve(__dirname, "../..");
const sourceRoot = path.resolve(__dirname, "../build-extension/source");
const modules = new Map();
function loadTypeScript(filename) {
    const absolute = path.resolve(filename);
    if (modules.has(absolute)) return modules.get(absolute);
    const result = { exports: {} };
    modules.set(absolute, result.exports);
    const transformed = ts.transpileModule(fs.readFileSync(absolute, "utf8"), {
        fileName: absolute, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    });
    vm.runInNewContext(transformed.outputText, {
        module: result, exports: result.exports, console,
        require: specifier => specifier.startsWith(".") ? loadTypeScript(path.resolve(path.dirname(absolute), specifier + ".ts")) : require(specifier),
    }, { filename: absolute });
    return result.exports;
}

const writer = loadTypeScript(path.join(sourceRoot, "build-env-writer.ts"));
const hooks = loadTypeScript(path.join(sourceRoot, "hooks.ts"));
const env = { useProductAds: true, useProductServer: false, useDebugTool: true };
function temporary(callback) {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "cocos-build-含空格 "));
    try { return callback(directory); }
    finally { fs.rmSync(directory, { recursive: true, force: true }); }
}

test("独立项目可安装和更新构建扩展，其他项目目录不会被覆盖", () => temporary(directory => {
    const { install } = require("../build-extension/install.cjs");
    assert.throws(() => install(directory), /assets/);
    fs.mkdirSync(path.join(directory, "assets"));
    const output = install(directory);
    assert.equal(require(path.join(output, "package.json")).name, "build-extension");
    const entry = path.join(output, "dist/hooks.js");
    assert.equal(typeof require(entry).onAfterBuild, "function");
    fs.writeFileSync(entry, "旧版本");
    install(directory);
    assert.match(fs.readFileSync(entry, "utf8"), /onAfterBuild/);
    fs.unlinkSync(path.join(output, "来源说明.md"));
    fs.writeFileSync(entry, "保留");
    assert.throws(() => install(directory), /保留原文件/);
    assert.equal(fs.readFileSync(entry, "utf8"), "保留");
}));

test("小游戏入口重复注入一次并保留原代码", () => temporary(directory => {
    const entry = path.join(directory, "game.js");
    fs.writeFileSync(entry, "require('./build-env');\r\nloadEngine();\r\nrequire('./build-env');\r\n");
    writer.writeBuildEnvToBuildOutput(directory, env);
    writer.writeBuildEnvToBuildOutput(directory, env);
    const source = fs.readFileSync(entry, "utf8");
    assert.equal((source.match(/^require\('\.\/build-env'\);$/gm) || []).length, 1);
    assert.match(source, /loadEngine\(\);/);
    assert.ok(source.startsWith("require('./build-env');\r\n"));
    const context = { console };
    vm.runInNewContext(fs.readFileSync(path.join(directory, "build-env.js"), "utf8"), context);
    assert.equal(JSON.stringify(context.__APP_BUILD_ENV__), JSON.stringify(env));
}));

test("网页入口重复注入一次，缺少 head 时仍可加载环境", () => {
    for (const html of ["<html><head></head><body>内容</body></html>", "<body>内容</body>"]) temporary(directory => {
        const entry = path.join(directory, "index.html");
        fs.writeFileSync(entry, html);
        writer.writeBuildEnvToBuildOutput(directory, env);
        writer.writeBuildEnvToBuildOutput(directory, env);
        const source = fs.readFileSync(entry, "utf8");
        assert.equal(source.split('<script src="./build-env.js"></script>').length - 1, 1);
        assert.match(source, /内容/);
    });
});

test("原生入口从 data 加载环境，重建时只注入一次并更新开关", () => temporary(directory => {
    const data = path.join(directory, "data");
    fs.mkdirSync(data);
    const entry = path.join(data, "main.js");
    fs.writeFileSync(entry, "require('src/system.bundle.js');\n");
    writer.writeBuildEnvToBuildOutput(directory, { ...env, useProductAds: false });
    writer.writeBuildEnvToBuildOutput(directory, env);
    assert.equal(fs.readFileSync(entry, "utf8"), "require('build-env.js');\nrequire('src/system.bundle.js');\n");
    const context = { console };
    vm.runInNewContext(fs.readFileSync(path.join(data, "build-env.js"), "utf8"), context);
    assert.equal(JSON.stringify(context.__APP_BUILD_ENV__), JSON.stringify(env));
    assert.equal(fs.existsSync(path.join(directory, "build-env.js")), false);
}));

test("无输出入口时失败，不生成孤立环境文件", () => temporary(directory => {
    assert.throws(() => writer.writeBuildEnvToBuildOutput(directory, env), /game\.js|index\.html/);
    assert.equal(fs.existsSync(path.join(directory, "build-env.js")), false);
}));

test("原生 Gradle 路径兼容中文目录，保留其他配置，重复导出不叠加", () => temporary(directory => {
    fs.mkdirSync(path.join(directory, "data"));
    fs.mkdirSync(path.join(directory, "proj"));
    fs.writeFileSync(path.join(directory, "data", "main.js"), "start();");
    const config = path.join(directory, "proj", "gradle.properties");
    fs.writeFileSync(config, "NATIVE_DIR=F:/游戏/native\r\nRES_PATH=F:/游戏/build\r\nPROP_APP_NAME=保留\r\n");
    writer.writeBuildEnvToBuildOutput(directory, env);
    writer.writeBuildEnvToBuildOutput(directory, env);
    const result = fs.readFileSync(config, "utf8");
    assert.ok(result.includes("NATIVE_DIR=F:/\\u6e38\\u620f/native\r\nRES_PATH=F:/\\u6e38\\u620f/build"));
    assert.ok(result.includes("PROP_APP_NAME=保留"));
    assert.equal(result.split("android.overridePathCheck=true").length, 2);
}));

test("构建钩子注入所选配置，默认开发环境，无额外确认交互", async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "cocos-build-hook-"));
    try {
        fs.writeFileSync(path.join(directory, "game.js"), "loadEngine();\n");
        await hooks.onBeforeBuild({});
        await hooks.onAfterBuild({}, { dest: directory });
        const context = { console };
        vm.runInNewContext(fs.readFileSync(path.join(directory, "build-env.js"), "utf8"), context);
        assert.equal(JSON.stringify(context.__APP_BUILD_ENV__), JSON.stringify({ useProductAds: false, useProductServer: false, useDebugTool: true }));
        const selected = { useProductAds: true, useProductServer: true, useDebugTool: false };
        await hooks.onAfterBuild({ packages: { "build-extension": selected } }, { dest: directory });
        vm.runInNewContext(fs.readFileSync(path.join(directory, "build-env.js"), "utf8"), context);
        assert.equal(JSON.stringify(context.__APP_BUILD_ENV__), JSON.stringify(selected));
        await assert.rejects(hooks.onAfterBuild({}, {}), /输出目录/);
    } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test("注入产物与纯运行时环境解析共用字段合同", () => {
    const runtime = loadTypeScript(path.join(frameworkRoot, "runtime/app-build-env.ts"));
    const context = { console };
    vm.runInNewContext(writer.createBuildEnvScript(env), context);
    const resolved = runtime.resolveAppBuildEnv({ defaultEnv: { useProductAds: false, useProductServer: false, useDebugTool: false }, injectedEnv: runtime.readInjectedBuildEnv(context) });
    assert.equal(resolved.source, "injected");
    assert.equal(JSON.stringify(resolved.env), JSON.stringify(env));
    for (const value of [undefined, null, {}, { ...env, useProductAds: "true" }]) {
        assert.equal(runtime.resolveAppBuildEnv({ defaultEnv: env, injectedEnv: value }).source, "default");
    }
});
