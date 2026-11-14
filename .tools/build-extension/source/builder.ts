/** Creator 构建面板的三个布尔开关，默认使用开发环境。 */
export const configs = {
    '*': {
        hooks: './hooks',
        options: {
            useProductAds: {
                label: '正式广告',
                description: '是否使用正式广告配置；具体广告位由宿主项目提供。',
                default: false,
                render: { ui: 'ui-checkbox' },
            },
            useProductServer: {
                label: '正式服务器',
                description: '是否使用正式服务器配置；服务器地址由宿主项目提供。',
                default: false,
                render: { ui: 'ui-checkbox' },
            },
            useDebugTool: {
                label: '调试工具',
                description: '是否启用宿主项目提供的调试入口。',
                default: true,
                render: { ui: 'ui-checkbox' },
            },
        },
    },
};

export function load(): void {}
export function unload(): void {}
