# 多游戏接入 Google Play

适用于 Cocos Creator 3.8.8 的 Google Play 原生工程。示例假设框架位于 `assets/game/scripts/framework`。每个游戏独立选择功能，公共代码随框架版本更新。只接某一项时，按下表保留对应的 Gradle 功能、Activity 注册和 TS 参数。

| 能力 | Gradle `features` | Activity 工厂 | TS 选项 |
| --- | --- | --- | --- |
| 激励视频 | `reward` | `PlayAds::create` | `rewardPlacement` |
| 插屏 | `interstitial` | 与激励共用一个 `PlayAds::create` | `interstitialPlacement` |
| 一次性商品 | `billing` | `PlayBilling::create` | `products` |
| Play Games 快照 | `cloud` | `PlayCloud.snapshots(new GameSnapshots())` | `cloud: true` |

例如只接内购时，配置 `features: ['billing']`、`new GooglePlayBridge(this, "sample.play", PlayBilling::create)` 和 `new GooglePlayClient({ channel: 'sample.play', products })`，清单只需加内购项。不会编译广告和云存档源码，也无需配置广告位或游戏服务。只接广告可跳过商品、许可公钥及云档配置。

## 1. 从本游戏导出构建配置

先在 Creator 新建 Google Play 任务，设置本项目的包名、场景、方向、ABI 和分包。导出为 `settings/base.json`。在宿主工程根目录运行以下命令，输出目录须已存在。宿主已安装 TypeScript 和 Node 类型依赖时可省略第一行。

```powershell
npm --prefix assets/game/scripts/framework/.tools ci
node assets/game/scripts/framework/.tools/build-extension/install.cjs .
$tool = 'assets/game/scripts/framework/.tools/google-play/create-build.cjs'
node $tool debug    settings/base.json settings/play-debug.json
node $tool internal settings/base.json settings/play-internal.json
node $tool release  settings/base.json settings/play-release.json
```

[预设工具](create-build.cjs) 保留项目入口与资源配置，目标 API 至少为 36，关闭 Creator 内置的 `googleBilling` 和 `playGames`，避免重复接入。服务器开关沿用输入，默认关闭。工具会过滤常见签名字段、拒绝未知绝对路径和覆盖已有文件。使用不含凭据的基础配置，提交前检查自定义插件字段。导入生成的任务后由 Creator 构建，`data/main.js` 由引擎生成。安装并启用框架 [构建扩展](../build-extension)，确保 `data/build-env.js` 随包生成。

| 任务 | Gradle 任务 | 调试工具 | 广告 | 云存档 |
| --- | --- | --- | --- | --- |
| debug | `assembleDebug` | 开 | 官方测试广告 | 关闭 |
| internal | `bundlePlayInternal` | 关 | 官方测试广告 | 按需启用 |
| release | `bundleRelease` | 关 | 当前游戏正式广告 | 按需启用 |

内测和正式包使用非调试资源。内测任务输出未签名 AAB，在本机用专用上传密钥签名。正式任务需在本机配置发布签名。**测试广告与测试购买是两件事**。有许可公钥时调试包也调用真实结算，只使用已加入许可测试的账号和测试卡验证购买。

## 2. 在 Android 工程选择模块

在 `native/engine/google-play/app/build.gradle` 的 `android` 和 `dependencies` 块之后添加以下内容。工程的版本号、目标 SDK、签名、ABI 和 CMake 仍由项目设置。

```groovy
ext.googlePlay = [
    root: file('../../../../assets/game/scripts/framework/.tools/google-play/android'),
    features: ['reward', 'interstitial', 'billing', 'cloud']
]
apply from: new File(googlePlay.root, 'play.gradle')
```

[play.gradle](android/play.gradle) 直接注册源码目录和 SDK 依赖。移除旧工程中重复的 Java 实现、SDK 依赖和同名 `playInternal` 构建类型。框架只读取本机 `native/engine/google-play/play.properties` 的以下字段。将该文件加入宿主 `.gitignore`，保留本游戏的应用标识和公钥即可。

```properties
admobAppId=
rewardUnit=
interstitialUnit=
playLicenseKey=
```

只填需要的广告位，正式广告标识必须有效且各不相同。启用内购后，内测和正式构建都会检查 Play Console 的 Base64 许可公钥。此处不使用服务账号、私钥或密码。

在 `app/AndroidManifest.xml` 保留网络权限。启用内购时，在 `manifest` 下添加 `<uses-permission android:name="com.android.vending.BILLING"/>`。以下项目放在 `application` 内，只保留启用项，两种广告共用一个应用 ID。

```xml
<meta-data android:name="com.google.android.gms.ads.APPLICATION_ID" android:value="${admobAppId}"/>
<meta-data android:name="cocos.play.rewardUnit" android:value="${rewardUnit}"/>
<meta-data android:name="cocos.play.interstitialUnit" android:value="${interstitialUnit}"/>
<meta-data android:name="cocos.play.licenseKey" android:value="${playLicenseKey}"/>
<meta-data android:name="com.google.android.gms.games.APP_ID" android:value="@string/play_games_project_id"/>
<provider android:name="com.google.android.gms.games.provider.PlayGamesInitProvider" android:enabled="${playGamesEnabled}"/>
```

云存档项目在 `app/res/values` 的 XML 中用不可翻译的字符串 `play_games_project_id` 声明本游戏的 Play Games 项目编号。后台启用游戏存档，配置对应包名、Play 应用签名证书和测试账号。不要复制其他游戏的槽名或编号。

## 3. 绑定 Activity

在宿主 `AppActivity` 添加字段，在 `onCreate` 完成 Cocos 初始化后创建桥。每个通道仅绑定一次。保留引擎已有的生命周期调用。

```java
import com.cocos.framework.play.*;

// AppActivity 字段
private GooglePlayBridge play;

// onCreate
play = new GooglePlayBridge(this, "sample.play",
    PlayAds::create, PlayBilling::create, PlayCloud.snapshots(new GameSnapshots()));

// onResume，放在 super.onResume() 后
if (play != null) play.resume();
// onPause，放在 super.onPause() 前
if (play != null) play.pause();
// onDestroy，放在 super.onDestroy() 前
if (play != null) play.destroy();
```

启用云存档时，实现本游戏的 `PlayCloud.SnapshotFormat`。每个会话使用一个稳定的槽名。`validate` 在工作线程执行，校验失败须抛出异常，避免使用损坏或不属于当前玩家的快照。示例 JSON 格式由宿主自行决定。

```java
final class GameSnapshots implements PlayCloud.SnapshotFormat {
    @Override public String slot() { return "profile_v1"; }
    @Override public void validate(String playerId, String data) throws org.json.JSONException {
        org.json.JSONObject save = new org.json.JSONObject(data);
        if (!playerId.equals(save.opt("owner")) || !Integer.valueOf(1).equals(save.opt("version"))
                || save.optJSONObject("progress") == null) {
            throw new org.json.JSONException("Invalid snapshot");
        }
    }
}
```

## 4. 在应用层创建客户端

从 [google-play-client.ts](../../core/services/platforms/google-play/google-play-client.ts) 显式导入。保持 `runtime` 和通用 `cocos` 入口独立。以下为 Android 装配示例，`deliverOnce` 和 `conflictUI` 由游戏提供。

```ts
import { native } from 'cc';
import { GooglePlayClient } from './framework/core/services/platforms/google-play/google-play-client';

const play = new GooglePlayClient({
    channel: 'sample.play',
    rewardPlacement: 'revive',
    interstitialPlacement: 'roundEnd',
    products: [
        { id: 'tickets', sku: 'ticket.pack', kind: 'consumable' },
        { id: 'extraChapter', kind: 'permanent' },
        { id: 'premium', kind: 'permanent', disablesAds: true },
    ],
    cloud: true,
});

play.onRestore(deliverOnce);
play.onSnapshotConflict(conflictUI);
play.connect(native.jsbBridgeWrapper, hasAdFreeEntitlement);
```

两端通道名须一致。在连接前订阅补单和冲突通知，`connect` 的返回值只表示启动消息发出。重连会清空缓存、结束旧请求并保留订阅。退出应用会话调用 `play.dispose()`，再次使用前重新订阅。接入 `AdsManager` 时用无参子类在构造函数中调用 `super(options)`，用 `ads.getProvider(子类)` 取得同一实例给商店和云存档使用。

- **广告**。`hasRewardVideo('revive')` 和 `hasInterstitial('roundEnd')` 查询缓存。`showRewardVideo` 返回 `success: true` 后才发奖励。`showInterstitial` 失败也应继续流程。隐私选项根据 `privacyRequired` 展示，点击调用 `showPrivacyOptions()`。每类支持一个原生广告单元，位置名、频率和奖励由游戏控制。
- **内购**。`sku` 默认等于 `id`。`price(id)` 有值时才可 `purchase(id)`。只处理 `verified` 结果，手动下单和 `onRestore` 走同一发货流程。按 `transactionId` 去重，把奖励和交易号一起持久化，成功后再 `await play.finish(order)`。失败保留记录等待重投。永久权益与是否去广告独立配置。已确认的永久订单在新档只恢复权益，不重复发赠品。仅支持一次性单件商品，采用设备本地验签。
- **云存档**。`cloudLoad()` 只有 `status === 'ok'` 且 `data === ''` 才能视作新档。`unavailable` 保留本地档。`cloudSave(playerId, expected, data)` 的 `expected` 是上次读取的完整原文。收到 `conflict` 后由宿主重新比较，禁止直接覆盖。SDK 同步冲突通过 `choose(playerId, local, cloud)` 传递两份原文，返回 `local`、`cloud` 或 `cancel`。`dismiss()` 收起待选界面。未提供处理器时取消选择。写入后再读回核对内容和 `pending === false`，确认同步后再做卸载恢复测试。

## 验证

在框架目录执行 `npm --prefix .tools test`。Node 用例覆盖跨项目会话隔离、商品策略、广告和云档异常处理、构建预设。检测到 JDK 时另行编译并运行 Java 商品目录测试。宿主还应在 Creator 构建后运行所选 Gradle 任务，核对最终清单和 SDK 依赖，并通过设备验证授权、测试广告、测试卡补单和重装恢复。
