/** 构建写入器与应用配置共用的纯 TypeScript 环境契约。 */
export interface AppBuildEnv {
    useProductAds: boolean;
    useProductServer: boolean;
    useDebugTool: boolean;
}

export type AppBuildEnvSource = "default" | "injected";

export interface ResolvedAppBuildEnv {
    env: AppBuildEnv;
    source: AppBuildEnvSource;
}

export const APP_BUILD_ENV_GLOBAL_KEY = "__APP_BUILD_ENV__";

export function readInjectedBuildEnv(root: any = globalThis): unknown {
    return root?.[APP_BUILD_ENV_GLOBAL_KEY];
}

export function normalizeBuildEnv(value: unknown): AppBuildEnv | null {
    if (!value || typeof value !== "object") {
        return null;
    }

    const source = value as Record<string, unknown>;
    if (
        typeof source.useProductAds !== "boolean" ||
        typeof source.useProductServer !== "boolean" ||
        typeof source.useDebugTool !== "boolean"
    ) {
        return null;
    }

    return {
        useProductAds: source.useProductAds,
        useProductServer: source.useProductServer,
        useDebugTool: source.useDebugTool,
    };
}

export function resolveAppBuildEnv(options: {
    defaultEnv: AppBuildEnv;
    injectedEnv?: unknown;
}): ResolvedAppBuildEnv {
    const injected = normalizeBuildEnv(options.injectedEnv);
    if (injected) {
        return { env: injected, source: "injected" };
    }

    return { env: options.defaultEnv, source: "default" };
}

export function formatAppBuildEnvLog(env: AppBuildEnv, source: AppBuildEnvSource): string {
    return `[BuildEnv] source=${source} useProductAds=${env.useProductAds} useProductServer=${env.useProductServer} useDebugTool=${env.useDebugTool}`;
}
