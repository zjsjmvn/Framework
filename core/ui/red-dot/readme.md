# 红点树

`RedDotTree` 是不依赖 Cocos 的唯一算法实现，`RedDotManager.instance` 继续提供共享单例入口。业务模块计算叶节点的数量，树维护父级总量，`RedDotComponent` 订阅路径并用静态节点上的 `UIOpacity` 展示。红点不负责发奖、扣款或保存业务状态。

## 路径和值

默认用下划线分段，例如 `Home_Equipment_Weapon`。父节点值等于直接子节点之和，只有叶节点允许直接改值。值必须为非负安全整数，增量可为负数，但最终结果不能小于零。非法路径、非叶写值、非法数值和总量溢出会抛错，不能把已有非零叶节点再扩展为父节点。

```typescript
const manager = RedDotManager.instance;
manager.changeValue('Home_Equipment_Weapon', 1);
manager.changeValue('Home_Equipment_Armor', 2);
manager.getValue('Home_Equipment'); // 3
```

单次修改只把差量传给祖先，不重新遍历兄弟节点；聚合成本为树深度。相同值不派发通知。动态子树清理的成本另按实际删除节点数计算。

`getValue(path)` 与 `getTreeNode(path)` 默认会创建缺少的零值路径，传入 `false` 可只读查询；`hasTreeNode(path)` 不创建。节点的值、父子关系与路径由树维护，业务使用路径 API 修改。需要自定义 `splitChar` 时，在注册任何路径或订阅前设置，之后不能更换。

## 订阅与批量更新

`subscribe(path, listener)` 支持同一路径的多个独立订阅，立即回放当前值，包括零。返回的解绑函数只移除本次订阅，多次调用安全。视图关闭或销毁时调用它。

```typescript
const stop = manager.subscribe('Home_Equipment', value => {
    // 此时叶节点及全部祖先的值已更新。
    equipmentOpacity.opacity = value > 0 ? 255 : 0;
});

manager.batch(() => {
    manager.changeValue('Home_Equipment_Weapon', 0);
    manager.changeValue('Home_Equipment_Armor', 1);
});
stop();
```

`batch(callback)` 为同步通知合并，支持嵌套，每个变化路径只派发最终值；批次开始与结束值相同则不通知。它不回滚业务：回调抛错时，已完成的修改仍保持树一致并正常派发。异步业务先完成并确认保存结果，再进入同步批次更新红点。

通知期间的重新赋值会更新完整聚合，并在下一轮派发，避免递归派发；本轮使用变更快照。移除的订阅会跳过，新增订阅先立即回放当前值。监听抛错不会中断其余订阅，也不会阻断祖先更新；纯树可通过构造参数 `onListenerError(error, path)` 接收异常，默认输出错误。

原有 `addPathAndBindListener`、`bindListenerToPath` 仍可调用，现在同样返回独立解绑函数。`removeListener(path)` 保留整路径解绑语义，传第二个回调参数时只删除该回调；新增组件使用返回函数管理生命周期。

## 静态组件与动态列表

红点节点由 scene/prefab 静态提供 `Sprite`、`UIOpacity` 和 `RedDotComponent`。组件保留 `redDotNodeType` 与 `_path` 序列化字段；启用时自动绑定非空 `_path`，禁用及销毁时只释放自己的订阅。空路径模板保持隐藏，不报错。显示只改变透明度，不切换节点 `active`。

固定入口用 `setStaticPath(path)`；动态类型组件用 `setDynamicPath(path)`。类型不一致会抛错。重新设置路径先释放旧订阅、清除旧显示，仅在组件当前启用时订阅；重新启用会回放最新值。列表项也可以使用静态类型与稳定业务身份路径，其节点复用不代表数据路径必须自动删除。

自动回收的动态路径段包含 `manager.dynamicRedDotNodeFlag`。动态节点归零时回收对应零值子树及全部索引；订阅独立于树节点保存，之后同一路径再次变正仍能收到通知。释放订阅时也会尝试回收零值动态分支。订阅的生命周期由返回的解绑函数或 `clear()` 管理。

`clean(path)` 对动态节点移除整棵子树并更新祖先，保留订阅；对静态节点保留旧的移除整路径监听语义。`removeNodeFromNodesMap(path)` 现在会一致地移除整棵子树，避免只删索引造成孤立节点。

## 会话与验证

- `reset()`：全部值归零，保留静态路径及订阅，动态零值分支正常回收。
- `clear()`：释放所有节点与订阅，不通知旧视图；旧解绑函数不能影响之后新建的订阅。
- `showValues()`：仅用于人工诊断，不参与常规刷新。

纯逻辑测试从源码运行，无需启动 Cocos。测试脚本位于框架的隐藏 `.tests/` 目录，不加入正式资源引用；依赖宿主工程安装的 TypeScript。可在框架根目录执行：

```powershell
node --test .tests/red-dot.test.cjs
```

覆盖宽树差量传播、批量最终通知、立即零值、多订阅独立解绑、重入与异常、动态回收再出现、非法输入和溢出、会话重置及组件启停与路径复用。实际节点纹理、层级及触摸仍由宿主的 Cocos 预览验收。
