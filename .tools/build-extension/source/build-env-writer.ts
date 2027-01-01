import * as fs from "fs";
import * as path from "path";

export interface BuildEnvOptions {
    useProductAds: boolean;
    useProductServer: boolean;
    useDebugTool: boolean;
}

const BUILD_ENV_FILE_NAME = "build-env.js";
const BUILD_ENV_REQUIRE_LINE = "require('./build-env');";
const BUILD_ENV_SCRIPT_TAG = '<script src="./build-env.js"></script>';

export function createBuildEnvScript(env: BuildEnvOptions): string {
    const payload = JSON.stringify({
        useProductAds: env.useProductAds === true,
        useProductServer: env.useProductServer === true,
        useDebugTool: env.useDebugTool === true,
    });

    return [
        "(function (root) {",
        `    root.__APP_BUILD_ENV__ = ${payload};`,
        "    console.log('[BuildEnv] injected useProductAds=' + root.__APP_BUILD_ENV__.useProductAds + ' useProductServer=' + root.__APP_BUILD_ENV__.useProductServer + ' useDebugTool=' + root.__APP_BUILD_ENV__.useDebugTool);",
        "})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this);",
        "",
    ].join("\n");
}

export function writeBuildEnvToBuildOutput(rootDir: string, env: BuildEnvOptions): void {
    if (!rootDir || !fs.existsSync(rootDir) || !fs.statSync(rootDir).isDirectory()) {
        throw new Error(`build environment output directory is invalid: ${rootDir}`);
    }

    const gameJsPath = path.join(rootDir, "game.js");
    const indexHtmlPath = path.join(rootDir, "index.html");
    const nativeEntry = path.join(rootDir, "data", "main.js");
    let output = rootDir;
    if (fs.existsSync(gameJsPath)) {
        injectGameJsLoader(gameJsPath);
    } else if (fs.existsSync(indexHtmlPath)) {
        injectIndexHtmlLoader(indexHtmlPath);
    } else if (fs.existsSync(nativeEntry)) {
        // JSB 以 data 为资源根目录，按完整文件名加载脚本。
        output = path.dirname(nativeEntry);
        injectGameJsLoader(nativeEntry, "require('build-env.js');");
        normalizeGradlePaths(path.join(rootDir, "proj", "gradle.properties"));
    } else {
        throw new Error(`build environment entry is missing: expected game.js, index.html or data/main.js in ${rootDir}`);
    }

    fs.writeFileSync(path.join(output, BUILD_ENV_FILE_NAME), createBuildEnvScript(env), "utf8");
}

// Creator 按 UTF-8 写入路径，Gradle 的 Properties.load(InputStream) 按 Latin-1 读取。
// 仅转义路径中的非 ASCII 字符。Windows 上 AGP 还会在解析项目时检查根目录。
function normalizeGradlePaths(filename: string): void {
    if (!fs.existsSync(filename)) return;
    const original = fs.readFileSync(filename, "utf8");
    const windowsProject = /^(?:NATIVE_DIR|RES_PATH)=[A-Za-z]:.*[^\x00-\x7f]/m.test(original);
    let normalized = original.replace(/^(?:NATIVE_DIR|RES_PATH|COCOS_ENGINE_PATH|RELEASE_STORE_FILE)=.*/gm,
        line => line.replace(/[^\x00-\x7f]/g, c => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0")));
    if (windowsProject && !/^\s*android\.overridePathCheck\s*=/m.test(original)) {
        const newline = original.includes("\r\n") ? "\r\n" : "\n";
        normalized += newline + "android.overridePathCheck=true" + newline;
    }
    if (normalized !== original) fs.writeFileSync(filename, normalized, "utf8");
}

function injectGameJsLoader(gameJsPath: string, loader = BUILD_ENV_REQUIRE_LINE): void {
    const content = fs.readFileSync(gameJsPath, "utf8");
    const newline = content.includes("\r\n") ? "\r\n" : "\n";
    const lines = content.split(/\r\n|\n/).filter(line => line.trim() !== loader);
    fs.writeFileSync(gameJsPath, [loader, ...lines].join(newline), "utf8");
}

function injectIndexHtmlLoader(indexHtmlPath: string): void {
    const content = fs.readFileSync(indexHtmlPath, "utf8");
    const newline = content.includes("\r\n") ? "\r\n" : "\n";
    const withoutExistingLoader = content.split(BUILD_ENV_SCRIPT_TAG).join("");
    const injected = `${BUILD_ENV_SCRIPT_TAG}${newline}`;
    if (withoutExistingLoader.includes("</head>")) {
        fs.writeFileSync(indexHtmlPath, withoutExistingLoader.replace("</head>", `${injected}</head>`), "utf8");
        return;
    }

    fs.writeFileSync(indexHtmlPath, `${injected}${withoutExistingLoader}`, "utf8");
}
