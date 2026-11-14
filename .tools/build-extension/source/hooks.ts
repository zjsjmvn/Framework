import { BuildEnvOptions, writeBuildEnvToBuildOutput } from './build-env-writer';

interface BuildOptions {
    packages?: Record<string, Partial<BuildEnvOptions>>;
}

/** 缺少正式环境标记时始终关闭；默认保留调试工具。 */
function readOptions(options: BuildOptions): BuildEnvOptions {
    const value = options?.packages?.['build-extension'];
    return {
        useProductAds: value?.useProductAds === true,
        useProductServer: value?.useProductServer === true,
        useDebugTool: value?.useDebugTool !== false,
    };
}

export const throwError = true;

export async function onBeforeBuild(options: BuildOptions): Promise<void> {
    console.log('[build-extension] 构建环境', readOptions(options));
}

/** 仅修改构建产物，不改写宿主 TypeScript 配置源码。 */
export async function onAfterBuild(options: BuildOptions, result: { dest?: string }): Promise<void> {
    if (!result?.dest) throw new Error('构建结果缺少输出目录，无法注入环境。');
    writeBuildEnvToBuildOutput(result.dest, readOptions(options));
}

export async function load(): Promise<void> {}
export async function unload(): Promise<void> {}
