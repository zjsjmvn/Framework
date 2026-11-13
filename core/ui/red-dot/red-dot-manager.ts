import { singleton } from '../../utils/decorator/singleton';
import RedDotTree from './red-dot-tree';

/** Cocos 共用入口；算法、状态与订阅均由同一份纯逻辑红点树维护。 */
@singleton
export default class RedDotManager extends RedDotTree {
    public static instance: RedDotManager;
}
