import TreeNode, { RedDotNodeType } from './tree-node';

export type RedDotListener = (value: number) => void;
export type RedDotUnsubscribe = () => void;
export interface RedDotTreeOptions {
    onListenerError?: (error: unknown, path: string) => void;
}

/** 纯逻辑红点树：叶值沿祖先差量传播，全部状态更新后才通知视图。 */
export class RedDotTree {
    private readonly allNodesMap = new Map<string, TreeNode>();
    private readonly listeners = new Map<string, Map<object, RedDotListener>>();
    private readonly pending = new Map<string, number>();
    private readonly onListenerError: (error: unknown, path: string) => void;
    private batchDepth = 0;
    private notifying = false;
    private generation = 0;
    private separator = '_';
    public readonly root = new TreeNode('Root', '');
    public dynamicRedDotNodeFlag = '----540ec1b6-61fe-4a0f-bcc8-8ee7ad4bbc3f----';

    constructor(options: RedDotTreeOptions = {}) {
        this.onListenerError = options.onListenerError ?? ((error, path) => console.error('红点监听异常：' + path, error));
    }

    public get splitChar(): string { return this.separator; }
    public set splitChar(value: string) {
        if (typeof value !== 'string' || !value || value.trim() !== value) {
            throw new Error('红点路径分隔符不能为空或包含首尾空白。');
        }
        if (value !== this.separator && (this.allNodesMap.size > 0 || this.listeners.size > 0)) {
            throw new Error('已有红点路径时不能修改分隔符。');
        }
        this.separator = value;
    }

    public addPath(path: string): TreeNode {
        const segments = this.validatePath(path);
        const existing = this.allNodesMap.get(path);
        if (existing) return existing;
        let parent = this.root;
        let fullPath = '';
        for (const name of segments) {
            fullPath = fullPath ? fullPath + this.separator + name : name;
            let child = parent.getChildByName(name);
            if (!child) {
                if (parent.value !== 0 && parent.childrenMap.size === 0) {
                    throw new Error('非零叶节点不能扩展为父节点：' + parent.fullPath);
                }
                const type = this.dynamicRedDotNodeFlag && name.includes(this.dynamicRedDotNodeFlag)
                    ? RedDotNodeType.Dynamic : RedDotNodeType.Static;
                child = new TreeNode(name, fullPath, parent, type, this);
                parent.attachFromTree(child);
                this.allNodesMap.set(fullPath, child);
            }
            parent = child;
        }
        return parent;
    }

    public getTreeNode(path: string, createIfInexistence = true): TreeNode | undefined {
        this.validatePath(path);
        return this.allNodesMap.get(path) ?? (createIfInexistence ? this.addPath(path) : undefined);
    }

    public getValue(path: string, createIfInexistence = true): number {
        return this.getTreeNode(path, createIfInexistence)?.value ?? 0;
    }

    public hasTreeNode(path: string): boolean {
        this.validatePath(path);
        return this.allNodesMap.has(path);
    }

    public changeValue(path: string, newValue: number): void {
        this.validateValue(newValue);
        const node = this.addPath(path);
        if (node.childrenMap.size > 0) throw new Error('不允许直接改变非叶节点的值：' + path);
        const difference = newValue - node.value;
        if (difference !== 0) this.propagate(node, difference);
        this.pruneZeroDynamicAncestors(node);
        this.flush();
    }

    public addValue(path: string, difference: number): void {
        if (!Number.isSafeInteger(difference)) throw new Error('红点增量必须为安全整数。');
        this.changeValue(path, this.getValue(path) + difference);
    }

    /** 同步事务只合并通知；回调抛错时已完成的修改仍保持一致并正常派发。 */
    public batch<T>(callback: () => T): T {
        this.batchDepth++;
        try { return callback(); }
        finally {
            this.batchDepth--;
            this.flush();
        }
    }

    public subscribe(path: string, listener: RedDotListener): RedDotUnsubscribe {
        if (typeof listener !== 'function') throw new Error('红点监听必须为函数。');
        const value = this.getValue(path);
        let group = this.listeners.get(path);
        if (!group) {
            group = new Map();
            this.listeners.set(path, group);
        }
        const token = {};
        group.set(token, listener);
        this.notifyOne(path, listener, value);
        let active = true;
        return () => {
            if (!active) return;
            active = false;
            const current = this.listeners.get(path);
            if (!current?.delete(token)) return;
            if (current?.size === 0) this.listeners.delete(path);
            const node = this.allNodesMap.get(path);
            if (node) this.pruneZeroDynamicAncestors(node);
        };
    }

    public addPathAndBindListener(path: string, listener: RedDotListener): RedDotUnsubscribe {
        return this.subscribe(path, listener);
    }

    public bindListenerToPath(path: string, listener: RedDotListener): RedDotUnsubscribe {
        return this.subscribe(path, listener);
    }

    /** 兼容旧入口；新增调用方优先使用 subscribe 返回的独立解绑函数。 */
    public removeListener(path: string, listener?: RedDotListener): void {
        this.validatePath(path);
        if (!listener) { this.listeners.delete(path); return; }
        const group = this.listeners.get(path);
        if (!group) return;
        for (const [token, callback] of group) if (callback === listener) group.delete(token);
        if (group.size === 0) this.listeners.delete(path);
    }

    /** 动态节点显式移除整棵子树，订阅保留；静态节点沿用旧的移除监听语义。 */
    public clean(path: string): void {
        const node = this.getTreeNode(path, false);
        if (!node) return;
        if (node.nodeType === RedDotNodeType.Static) { this.removeListener(path); return; }
        this.removeSubtree(node);
        this.flush();
    }

    /** 移除节点及后代，保持祖先总量与路径索引一致；订阅可等待该路径重新出现。 */
    public removeNodeFromNodesMap(path: string): void {
        const node = this.getTreeNode(path, false);
        if (!node) return;
        this.removeSubtree(node);
        this.flush();
    }

    /** 值归零，保留静态路径与全部订阅；动态路径按原规则回收。 */
    public reset(): void {
        this.batch(() => {
            for (const node of Array.from(this.allNodesMap.values())) {
                if (this.allNodesMap.get(node.fullPath) === node && node.childrenMap.size === 0) {
                    this.changeValue(node.fullPath, 0);
                }
            }
        });
    }

    /** 完整释放当前会话，不派发通知。旧解绑函数不会影响之后创建的订阅。 */
    public clear(): void {
        this.generation++;
        this.listeners.clear();
        this.pending.clear();
        this.allNodesMap.clear();
        this.root.clearChildrenFromTree();
        this.root.setValueFromTree(0);
    }

    public showValues(): void {
        this.allNodesMap.forEach((node, path) => console.log('红点值：', path, node.value));
    }

    private validatePath(path: string): string[] {
        if (typeof path !== 'string' || !path || path.trim() !== path) {
            throw new Error('红点路径不能为空或包含首尾空白。');
        }
        const segments = path.split(this.separator);
        if (segments.some(segment => !segment || segment.trim() !== segment)) {
            throw new Error('红点路径不能包含空段或首尾空白：' + path);
        }
        return segments;
    }

    private validateValue(value: number): void {
        if (!Number.isSafeInteger(value) || value < 0) throw new Error('红点值必须为非负安全整数。');
    }

    private mark(path: string, oldValue: number): void {
        if (!this.pending.has(path)) this.pending.set(path, oldValue);
    }

    private propagate(node: TreeNode, difference: number): void {
        const ancestors: TreeNode[] = [];
        for (let current: TreeNode | null = node; current; current = current.parent) {
            this.validateValue(current.value + difference);
            ancestors.push(current);
        }
        for (const current of ancestors) {
            this.mark(current.fullPath, current.value);
            current.setValueFromTree(current.value + difference);
        }
    }

    private pruneZeroDynamicAncestors(node: TreeNode): void {
        let candidate: TreeNode | undefined;
        for (let current: TreeNode | null = node; current && current !== this.root; current = current.parent) {
            if (current.value === 0 && current.nodeType === RedDotNodeType.Dynamic) candidate = current;
        }
        if (candidate) this.removeSubtree(candidate);
    }

    private removeSubtree(node: TreeNode): void {
        if (node.value !== 0 && node.parent) this.propagate(node.parent, -node.value);
        const stack = [node];
        while (stack.length) {
            const current = stack.pop()!;
            for (const child of current.childrenMap.values()) stack.push(child);
            if (current.value !== 0) this.mark(current.fullPath, current.value);
            current.setValueFromTree(0);
            this.allNodesMap.delete(current.fullPath);
            current.detachFromTree();
            current.clearChildrenFromTree();
        }
    }

    private flush(): void {
        if (this.batchDepth > 0 || this.notifying) return;
        this.notifying = true;
        try {
            while (this.pending.size > 0) {
                const generation = this.generation;
                const changes = Array.from(this.pending, ([path, oldValue]) => ({
                    path, oldValue, value: path ? this.allNodesMap.get(path)?.value ?? 0 : this.root.value,
                }));
                this.pending.clear();
                for (const { path, oldValue, value } of changes) {
                    if (generation !== this.generation) break;
                    if (oldValue === value) continue;
                    const group = this.listeners.get(path);
                    if (!group) continue;
                    for (const [token, listener] of Array.from(group)) {
                        if (generation !== this.generation) break;
                        if (this.listeners.get(path)?.get(token) === listener) this.notifyOne(path, listener, value);
                    }
                }
            }
        } finally { this.notifying = false; }
    }

    private notifyOne(path: string, listener: RedDotListener, value: number): void {
        try { listener(value); }
        catch (error) {
            try { this.onListenerError(error, path); }
            catch { /* 异常处理器也不能阻断树的聚合与其余订阅。 */ }
        }
    }
}

export default RedDotTree;
