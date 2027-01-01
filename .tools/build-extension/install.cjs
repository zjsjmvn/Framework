"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

function install(projectRoot) {
    const project = fs.realpathSync(projectRoot);
    if (!fs.statSync(path.join(project, "assets"), { throwIfNoEntry: false })?.isDirectory()) {
        throw new Error("请指定含有 assets 的 Creator 项目根目录。");
    }
    const extensions = path.join(project, "extensions");
    const target = path.join(extensions, "build-extension");
    const dist = path.join(target, "dist");
    const notice = path.join(target, "来源说明.md");
    for (const location of [extensions, target, dist]) {
        if (fs.lstatSync(location, { throwIfNoEntry: false })?.isSymbolicLink()) {
            throw new Error("无法写入通过链接指向的扩展目录。");
        }
    }
    if (fs.existsSync(target) && fs.readdirSync(target).length && !fs.existsSync(notice)) {
        throw new Error("目标目录已有其他扩展内容，已保留原文件。");
    }

    const compiler = require.resolve("typescript/bin/tsc", { paths: [__dirname, project] });
    const staging = fs.mkdtempSync(path.join(os.tmpdir(), "cocos-extension-"));
    try {
        // 先在临时目录完成编译。编译失败时，项目仍可使用上一次安装的扩展。
        const result = spawnSync(process.execPath, [compiler, "--project", path.join(__dirname, "tsconfig.json"),
            "--outDir", staging], { cwd: project, stdio: "inherit", windowsHide: true });
        if (result.error) throw result.error;
        if (result.status !== 0) throw new Error("构建扩展编译失败。");

        const files = fs.readdirSync(staging).map(name => [path.join(staging, name), path.join(dist, name)]);
        files.push([path.join(__dirname, "package.json"), path.join(target, "package.json")]);
        for (const dest of [...files.map(([, dest]) => dest), notice]) {
            if (fs.lstatSync(dest, { throwIfNoEntry: false })?.isSymbolicLink()) {
                throw new Error("扩展输出文件不能是链接。");
            }
        }
        fs.mkdirSync(dist, { recursive: true });
        fs.writeFileSync(notice, "# 生成的构建扩展\n\n源码位于公共框架的 `.tools/build-extension`。重新安装后在 Creator 中重载扩展。此生成目录不提交。\n");
        for (const [from, to] of files) fs.copyFileSync(from, to);
        return target;
    } finally {
        fs.rmSync(staging, { recursive: true, force: true });
    }
}

module.exports = { install };

if (require.main === module) {
    if (process.argv.length !== 3 || process.argv[2] === "--help") {
        console.log("node install.cjs <Creator 项目根目录>");
        if (process.argv[2] !== "--help") process.exitCode = 1;
    } else {
        try {
            console.log("已安装构建扩展，请在 Creator 中重载", install(process.argv[2]));
        } catch (error) {
            console.error(error.message);
            process.exitCode = 1;
        }
    }
}
