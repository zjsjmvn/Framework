import { Component, Enum, UIOpacity, _decorator } from 'cc';
import RedDotManager from './red-dot-manager';
import { RedDotNodeType } from './tree-node';
import type { RedDotUnsubscribe } from './red-dot-tree';

const { ccclass, property, requireComponent } = _decorator;

@ccclass('RedDotComponent')
@requireComponent(UIOpacity)
export default class RedDotComponent extends Component {
    @property({
        type: Enum(RedDotNodeType),
        displayName: '红点节点类型',
        tooltip: '固定入口使用静态类型；动态列表项使用动态类型，动态路径段需包含管理器的动态标记。',
    })
    public redDotNodeType: RedDotNodeType = RedDotNodeType.Static;

    @property({ displayName: '红点路径', tooltip: '使用下划线分隔业务路径，启用时自动订阅。' })
    public _path = '';
    protected currentValue = 0;
    private unsubscribe: RedDotUnsubscribe | undefined;

    protected onLoad(): void { this.onValueChanged(0); }

    protected onEnable(): void {
        this.bindPath();
    }

    protected onDisable(): void {
        this.releasePath();
    }

    protected onDestroy(): void {
        this.releasePath();
    }

    public onValueChanged(value: number): void {
        this.currentValue = value;
        this.node.getComponent(UIOpacity)!.opacity = value > 0 ? 255 : 0;
    }

    public setDynamicPath(path: string): void { this.setPath(path, RedDotNodeType.Dynamic); }
    public setStaticPath(path: string): void { this.setPath(path, RedDotNodeType.Static); }

    public changeValueToZero(): void {
        RedDotManager.instance.changeValue(this._path, 0);
    }

    private setPath(path: string, type: RedDotNodeType): void {
        if (this.redDotNodeType !== type) throw new Error('红点路径与节点类型不一致。');
        RedDotManager.instance.getTreeNode(path);
        this.releasePath();
        this._path = path;
        this.onValueChanged(0);
        if (this.enabledInHierarchy) this.bindPath();
    }

    private bindPath(): void {
        this.releasePath();
        if (!this._path) { this.onValueChanged(0); return; }
        this.unsubscribe = RedDotManager.instance.subscribe(this._path, value => this.onValueChanged(value));
    }

    private releasePath(): void {
        this.unsubscribe?.();
        this.unsubscribe = undefined;
    }
}
