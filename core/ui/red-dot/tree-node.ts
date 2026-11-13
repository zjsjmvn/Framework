import type RedDotTree from './red-dot-tree';

export enum RedDotNodeType {
    Static,
    Dynamic,
}

/** 红点树的只读节点；修改值统一经过所属树，保证祖先与通知一致。 */
export default class TreeNode {
    private readonly children = new Map<string, TreeNode>();
    private currentValue = 0;
    private parentNode: TreeNode | null;

    constructor(
        public readonly name: string,
        public readonly fullPath: string = name,
        parent: TreeNode | null = null,
        public readonly nodeType: RedDotNodeType = RedDotNodeType.Static,
        private readonly owner?: RedDotTree,
    ) {
        this.parentNode = parent;
    }

    public get value(): number { return this.currentValue; }
    public get parent(): TreeNode | null { return this.parentNode; }
    public get childrenMap(): ReadonlyMap<string, TreeNode> { return this.children; }

    public getChildByName(name: string): TreeNode | undefined { return this.children.get(name); }

    public updateValue(value?: number): void {
        if (value === undefined) return;
        if (!this.owner) throw new Error('独立节点不能修改红点值。');
        this.owner.changeValue(this.fullPath, value);
    }

    public addValue(value: number): void {
        if (!this.owner) throw new Error('独立节点不能修改红点值。');
        this.owner.addValue(this.fullPath, value);
    }

    /** @internal 仅由所属红点树维护节点与索引。 */
    public setValueFromTree(value: number): void { this.currentValue = value; }
    /** @internal */
    public attachFromTree(node: TreeNode): void { this.children.set(node.name, node); }
    /** @internal */
    public detachFromTree(): void {
        this.parentNode?.children.delete(this.name);
        this.parentNode = null;
    }
    /** @internal */
    public clearChildrenFromTree(): void { this.children.clear(); }

    public toString(): string { return this.fullPath; }
}
