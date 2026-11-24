const fs = require("fs");
const path = require("path");
const { generateThorBindingRegion } = require("./thor-bind-exporter");
const { compareThorBindingRegions } = require("./thor-bind-schema");

function checkThorBindings(options) {
    if (!options.scriptPath) {
        throw new Error("绑定一致性检查需要 --script。");
    }
    const projectRoot = options.projectRoot ?? process.cwd();
    const scriptPath = path.resolve(projectRoot, options.scriptPath);
    const region = generateThorBindingRegion(options);
    const differences = compareThorBindingRegions(region, fs.readFileSync(scriptPath, "utf8"));
    return { current: differences.length === 0, differences, scriptPath, region };
}

function assertThorBindingsCurrent(options) {
    const result = checkThorBindings(options);
    if (!result.current) {
        const command = [
            "npm run export:thor-bind --",
            options.projectRoot ? `--project-root "${options.projectRoot}"` : "",
            `--asset "${options.assetPath}"`,
            `--node "${options.nodeName}"`,
            options.componentName ? `--component "${options.componentName}"` : "",
            `--script "${options.scriptPath}" --write`,
        ].filter(Boolean).join(" ");
        throw new Error([
            `${options.componentName ?? options.nodeName} 绑定声明过期（${result.scriptPath}）`,
            ...result.differences,
            `重新导出请运行 ${command}`,
        ].join("\n"));
    }
    return result;
}

module.exports = {
    checkThorBindings,
    assertThorBindingsCurrent,
};
