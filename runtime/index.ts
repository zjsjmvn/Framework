/** 不依赖 Cocos、场景、存档或平台宿主的公共逻辑入口。 */
export { ECS } from '../libs/ecs/ecs';
export { NumericComponent, NumericType } from '../libs/ecs/numeric-component';
export { default as LCGRandom } from '../core/utils/random/lcg-random-bigger';
export { RedDotTree } from '../core/ui/red-dot/red-dot-tree';
export type { RedDotListener, RedDotUnsubscribe, RedDotTreeOptions } from '../core/ui/red-dot/red-dot-tree';
export { RedDotNodeType } from '../core/ui/red-dot/tree-node';
export * from './app-build-env';
