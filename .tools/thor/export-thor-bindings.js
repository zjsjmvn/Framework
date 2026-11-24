#!/usr/bin/env node

const { exportThorBindings, parseArgs } = require("./thor-bind-exporter");

try {
    const options = parseArgs(process.argv.slice(2));
    if (options.check) {
        const { assertThorBindingsCurrent } = require("./thor-bind-checker");
        const { scriptPath } = assertThorBindingsCurrent(options);
        console.log(`[Thor] 绑定声明一致（${scriptPath}）`);
    } else {
        const result = exportThorBindings(options);
        if (options.write) {
            const status = result.changed ? "updated" : "unchanged";
            console.log(`[Thor] uikiller binding ${status}: ${result.outputPath}`);
        } else {
            process.stdout.write(result.content);
        }
    }
} catch (error) {
    console.error(`[Thor] failed to export uikiller binding: ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
}
