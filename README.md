# Cocos 公共框架

面向 Cocos Creator 3.8.8 的可复用框架，通过 Git 子模块接入项目。`core/` 与 `libs/` 保持现有目录及资源 UUID；应用壳、场景、玩法、业务存档、广告位和联网配置由宿主项目负责。

## 公共入口

| 入口 | 适用范围 | 能力 |
| --- | --- | --- |
| `runtime/index.ts` | Node、服务器、纯逻辑测试与游戏规则 | ECS、NumericComponent、BigInt 版 LCGRandom、红点纯树、构建环境契约 |
| `cocos/index.ts` | Cocos 应用装配与界面 | 服务容器、事件、Thor、弹窗、资源、音频、VM、红点组件、引导与实体节点桥接 |

业务纯逻辑只从 `runtime` 导入。`cocos` 入口不导出广告 provider 或平台适配器；应用按目标平台显式导入需要的实现。原有具体路径仍可使用，新增应用优先使用这两个入口。

```ts
import { ECS, NumericComponent, NumericType } from './framework/runtime';
import { GameContext, UIManager, UIPopup } from './framework/cocos';
```

## Google Play

[多游戏接入指南](.tools/google-play/README.md) 提供 Creator 预设生成命令、Gradle 配置、清单、Activity 和 TypeScript 示例。Android 可独立启用激励视频、插屏、一次性商品和云存档。项目只需引用一套 [GooglePlayClient](core/services/platforms/google-play/google-play-client.ts) 和 [原生模块](.tools/google-play/android)，按需编译 SDK。包名、广告位、商品和奖励、快照格式、同步策略及界面归宿主所有。

## 接入与资源要求

将仓库固定到宿主的 `assets/game/scripts/framework` 并提交子模块引用。资源和目录的 `.meta` 必须与源码一同入库，移动资源时保留原 UUID。

- 启动前由应用导入服务注册模块，再调用 `GameContext.init()`；组件服务默认在当前场景 `Canvas` 下寻找。
- 弹窗由应用提供静态 Prefab 并调用 `UIManager.registerUIPrefab` 登记。根节点挂弹窗子类，默认父节点为 `Canvas`；空白关闭和动画所需节点遵循 [UI 协议](core/ui/AGENTS.md)。
- 音频与其他资源路径通过应用传入的 bundle 登记，不要求任何特定游戏资源。引导默认遮罩无需外部图片，手指图片及遮罩 Prefab 可选。
- 平台 API 由对应 SDK 提供；平台 provider 只在能力存在时初始化。小游戏全局对象及 SDK 类型声明由接入项目提供。
- `EncryptUtil` 使用已有全局 CryptoJS，使用加密前由应用显式加载 `libs/encrypt/crypto-js.js`；密钥与 IV 由应用传入。默认本地存储不加密。
- `GameContext`、Thor、原型扩展以及 Cocos 界面不属于无界面运行层；按需导入，避免让 Node 游戏规则依赖它们。

## 独立验证与工具

需要 Node.js 22.12 或更新版本。在框架目录运行：

```powershell
cd .tools
npm ci
npm test
```

统一验证包含运行时依赖闭包、源码模块路径及大小写、TypeScript 转译、纯逻辑入口严格类型检查、ECS、数值、红点、引导与工具回归。`.tools/tsconfig.runtime.json` 只检查纯逻辑公共入口及其依赖；完整 Cocos 历史源码仍有单独的类型问题，不能把这里通过当作全框架类型检查通过。

独立使用时，Node 依赖安装在隐藏的 `.tools/node_modules`；接入模板时也可统一由宿主根 `node_modules` 提供，工具按标准模块规则自动回退。测试与命令行工具放在 `.tools` 或已有 `.tests` 中，这些目录不作为 Cocos 运行时资产。宿主 TypeScript 配置应显式排除它们，Creator 中也应确认隐藏目录未登记为资源。不要在 `core/`、`libs/`、`runtime/` 或 `cocos/` 添加 Node 工具及测试依赖。

Creator 声明生成后，执行 `.tools/check-cocos-types.cjs --project-root <宿主目录>` 检查资产类型回归。它会如实报告历史框架诊断，并拒绝新增应用错误或基线外框架错误；完整类型检查和回归检查使用独立结果字段。固定选项、已知诊断与维护方式见 [Cocos 类型基线](.tools/类型检查.md)。

在宿主根目录运行 `node <框架目录>/.tools/thor/export-thor-bindings.js --asset <资源> --node <节点> --component <类名>` 可离线导出绑定。加 `--script <脚本> --check` 会按字段和类型检查声明，只读并在发现差异时返回非零退出码。将 `--check` 换成 `--write` 可重新生成已有 `uikiller` 区块。

在宿主根目录执行 `node assets/game/scripts/framework/.tools/build-extension/install.cjs .` 编译安装构建扩展。将生成的 `extensions/build-extension/` 加入宿主忽略列表，更新后在 Creator 中重载。触摸、弹窗动画、平台广告和原生音频仍需在 Creator 预览或对应真机验证。
