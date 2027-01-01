import { GooglePlayBridge, Message, NativeSession } from './native-session';
export type { GooglePlayBridge } from './native-session';

export interface GooglePlayProduct {
    readonly id: string;
    /** 默认与游戏内编号相同。 */
    readonly sku?: string;
    readonly kind: 'consumable' | 'permanent';
    readonly disablesAds?: boolean;
}

export interface GooglePlayOptions {
    readonly channel: string;
    readonly products?: readonly GooglePlayProduct[];
    readonly rewardPlacement?: string;
    readonly interstitialPlacement?: string;
    readonly cloud?: boolean;
}

export interface GooglePlayOrder {
    readonly status: 'verified';
    readonly productId: string;
    readonly transactionId: string;
    readonly acknowledged: boolean;
}
export type GooglePlayPurchaseResult = GooglePlayOrder | { status: 'cancelled' | 'pending' | 'failed' };

type Unavailable = { status: 'unavailable' };
export type GooglePlayLoadResult = { status: 'ok'; playerId: string; data: string; pending?: boolean } | Unavailable;
export type GooglePlaySaveResult = { status: 'ok'; playerId: string }
    | { status: 'conflict'; playerId: string; data: string } | Unavailable;

/** 显示界面、校验玩家和存档内容由宿主完成。 */
export interface GooglePlayConflictHandler {
    choose(playerId: string, local: string, cloud: string): Promise<'local' | 'cloud' | 'cancel'>;
    dismiss(): void;
}

function validId(id: string): boolean {
    return typeof id === 'string' && !!id && id === id.trim();
}

/** 宿主按需开启平台能力。原始订单、令牌和广告单元 ID 均留在 Android。 */
export class GooglePlayClient {
    private readonly options: GooglePlayOptions;
    private readonly products = new Map<string, GooglePlayProduct>();
    private session?: NativeSession;
    private restore?: (order: GooglePlayOrder) => void;
    private readonly prices = new Map<string, string>();
    private active?: 'purchase' | 'reward' | 'interstitial';
    private disabled = false;
    private reward = false;
    private interstitial = false;
    privacyRequired = false;
    revision = 0;
    private conflict?: GooglePlayConflictHandler;
    private snapshotChoice?: { requestId: string; handler: GooglePlayConflictHandler };

    constructor(options: GooglePlayOptions) {
        const { channel, rewardPlacement, interstitialPlacement } = options;
        if (!validId(channel) || (rewardPlacement !== undefined && !validId(rewardPlacement)) ||
            (interstitialPlacement !== undefined && !validId(interstitialPlacement))) {
            throw new Error('Google Play 通道和广告位名称不能为空或含首尾空格');
        }
        this.options = { ...options };
        const skus = new Set<string>();
        for (const product of options.products ?? []) {
            const { id, sku = id, kind } = product;
            if (!validId(id) || !validId(sku) || this.products.has(id) || skus.has(sku)) {
                throw new Error('Google Play 商品 ID 和 SKU 必须有效且一一对应');
            }
            if (kind !== 'consumable' && kind !== 'permanent') throw new Error('无效的 Google Play 商品类型');
            skus.add(sku);
            this.products.set(id, { ...product });
        }
    }

    /** 返回是否已发送启动请求。商品价格和广告缓存通过原生事件异步更新。 */
    connect(bridge: GooglePlayBridge | undefined, noAds = false): boolean {
        this.disconnect();
        if (!bridge) return false;
        const { channel, rewardPlacement, interstitialPlacement, cloud } = this.options;
        const reward = !!rewardPlacement;
        const interstitial = !!interstitialPlacement;
        const products: Record<string, string> = Object.create(null);
        const productTypes: Record<string, string> = Object.create(null);
        this.products.forEach(({ id, sku, kind }) => {
            products[id] = sku ?? id;
            productTypes[id] = kind;
        });
        this.disabled = noAds;
        this.session = new NativeSession(bridge, channel, this.receive);
        if (this.session.start({ products, productTypes, noAds, ads: reward || interstitial,
            reward, interstitial, cloud: cloud === true })) return true;
        this.disconnect();
        return false;
    }

    private readonly receive = (data: Message) => {
        switch (data.type) {
            case 'ads':
                if (!this.hasAds) return;
                this.reward = !!this.options.rewardPlacement && data.reward === true;
                this.interstitial = !!this.options.interstitialPlacement && data.interstitial === true;
                this.privacyRequired = data.privacy === true;
                this.revision++;
                return;
            case 'catalog': {
                if (!this.products.size) return;
                const prices = data.prices as Message;
                this.prices.clear();
                this.products.forEach(({ id }) => {
                    const price = prices?.[id];
                    if (typeof price === 'string' && price.trim()) this.prices.set(id, price);
                });
                this.revision++;
                return;
            }
            case 'restore': {
                const order = this.verified(data);
                if (order) {
                    this.restore?.(order);
                    this.revision++;
                }
                return;
            }
            case 'cloudConflict':
                if (this.options.cloud && typeof data.requestId === 'string' && data.requestId) {
                    void this.chooseSnapshot(data.requestId, data);
                }
                return;
            case 'cloudConflictEnd':
                if (data.requestId === this.snapshotChoice?.requestId) this.endSnapshotChoice();
                return;
        }
    };

    private disconnect(): void {
        if (!this.session) return;
        this.session.close();
        this.session = undefined;
        this.active = undefined;
        this.reward = this.interstitial = this.privacyRequired = false;
        this.prices.clear();
        this.revision++;
        this.endSnapshotChoice();
    }

    dispose(): void {
        this.conflict = undefined;
        this.restore = undefined;
        this.disconnect();
    }

    price(productId: string): string | undefined { return this.prices.get(productId); }

    onRestore(receive: (order: GooglePlayOrder) => void): () => void {
        this.restore = receive;
        return () => { if (this.restore === receive) this.restore = undefined; };
    }

    private verified(data: Message): GooglePlayOrder | undefined {
        const { status, productId, transactionId, acknowledged } = data;
        if (status !== 'verified' || typeof productId !== 'string' || !this.products.has(productId) ||
            typeof transactionId !== 'string' || !/^[0-9a-f]{64}$/.test(transactionId) ||
            typeof acknowledged !== 'boolean') return undefined;
        return { status, productId, transactionId, acknowledged };
    }

    async purchase(productId: string): Promise<GooglePlayPurchaseResult> {
        const session = this.session;
        if (!session || !this.prices.has(productId) || this.active) return { status: 'failed' };
        this.active = 'purchase';
        try {
            const data = await session.request('purchase', { productId }, 140);
            if (session !== this.session || data.productId !== productId) return { status: 'failed' };
            if (data.status === 'cancelled' || data.status === 'pending') return { status: data.status };
            return this.verified(data) ?? { status: 'failed' };
        } finally {
            if (this.session === session) this.active = undefined;
        }
    }

    /** 宿主将订单和奖励持久化后再确认或消耗，失败时可等待平台重投。 */
    async finish({ productId, transactionId }: Pick<GooglePlayOrder, 'productId' | 'transactionId'>): Promise<void> {
        const session = this.session;
        const product = this.products.get(productId);
        if (!session || !product || !/^[0-9a-f]{64}$/.test(transactionId)) throw new Error('无法完成 Play 订单');
        if (product.disablesAds && !this.disabled && this.hasAds) {
            this.disabled = true;
            session.send('disableAds');
            this.revision++;
        }
        const result = await session.request('finish', { productId, transactionId }, 45);
        if (session !== this.session || result.success !== true) throw new Error('等待 Play 重投未完成交易');
    }

    // 实现 IAdProvider 所需的接口。原生侧在授权后预加载，展示结束时自动补充。
    init(): void {}
    async showBanner(_pos?: string): Promise<boolean> { return false; }
    hideBanner(_pos?: string): void {}

    private get hasAds(): boolean { return !!(this.options.rewardPlacement || this.options.interstitialPlacement); }
    get isShowingRewardVideo(): boolean { return this.active === 'reward'; }
    get isShowingInterstitial(): boolean { return this.active === 'interstitial'; }

    showPrivacyOptions(): void {
        if (this.privacyRequired && !this.active) this.session?.send('privacy');
    }

    hasRewardVideo(pos: string): boolean {
        return pos === this.options.rewardPlacement && !this.disabled && !this.active && this.reward;
    }
    hasInterstitial(pos: string): boolean {
        return pos === this.options.interstitialPlacement && !this.disabled && !this.active && this.interstitial;
    }
    async preloadRewardVideo(): Promise<boolean> { return this.hasRewardVideo(this.options.rewardPlacement ?? ''); }
    async preloadInterstitial(pos: string): Promise<boolean> { return this.hasInterstitial(pos); }

    async showRewardVideo(pos: string) {
        if (!this.hasRewardVideo(pos)) return { success: false, skip: false, errMsg: '视频暂不可用' };
        this.reward = false;
        const success = await this.showAd('reward');
        return { success, skip: false, errMsg: success ? '' : '未完整观看视频' };
    }

    async showInterstitial(pos: string) {
        if (!this.hasInterstitial(pos)) return { success: false, errMsg: '插屏暂不可用' };
        this.interstitial = false;
        const success = await this.showAd('interstitial');
        return { success, errMsg: success ? '' : '插屏展示失败' };
    }

    private async showAd(format: 'reward' | 'interstitial'): Promise<boolean> {
        const session = this.session;
        if (!session) return false;
        this.active = format;
        try {
            const result = await session.request('ad', { format }, 200);
            return this.session === session && result.success === true;
        } finally {
            if (this.session === session) this.active = undefined;
        }
    }

    async cloudLoad(): Promise<GooglePlayLoadResult> {
        const session = this.session;
        if (!session || !this.options.cloud) return { status: 'unavailable' };
        const { status, playerId, data, pending } = await session.request('cloudLoad', {}, 90);
        // 空字符串是原生明确确认的新档。缺字段或超时不能被解释为可覆盖的空档。
        if (session !== this.session || status !== 'ok' || typeof playerId !== 'string' ||
            !playerId.trim() || typeof data !== 'string') return { status: 'unavailable' };
        return typeof pending === 'boolean' ? { status, playerId, data, pending } : { status, playerId, data };
    }

    async cloudSave(playerId: string, expected: string, data: string): Promise<GooglePlaySaveResult> {
        const session = this.session;
        if (!session || !this.options.cloud || !playerId.trim() || !data) return { status: 'unavailable' };
        const reply = await session.request('cloudSave', { playerId, expected, data }, 90);
        if (session === this.session && reply.playerId === playerId) {
            if (reply.status === 'ok') return { status: 'ok', playerId };
            if (reply.status === 'conflict' && typeof reply.data === 'string') {
                return { status: 'conflict', playerId, data: reply.data };
            }
        }
        return { status: 'unavailable' };
    }

    cloudRestored(): void {
        if (this.options.cloud) this.session?.send('cloudRestored');
    }

    onSnapshotConflict(handler: GooglePlayConflictHandler): () => void {
        if (this.conflict !== handler) this.cancelSnapshotConflict();
        this.conflict = handler;
        return () => {
            if (this.conflict !== handler) return;
            this.conflict = undefined;
            this.cancelSnapshotConflict();
        };
    }

    cancelSnapshotConflict(): void {
        if (!this.snapshotChoice) return;
        this.session?.send('cloudResolve', { requestId: this.snapshotChoice.requestId, status: 'cancel' });
        this.endSnapshotChoice();
    }

    private async chooseSnapshot(requestId: string, { playerId, local, cloud }: Message): Promise<void> {
        if (this.snapshotChoice?.requestId === requestId) return;
        if (this.snapshotChoice || !this.conflict || typeof playerId !== 'string' || !playerId.trim() ||
            typeof local !== 'string' || typeof cloud !== 'string') {
            this.session?.send('cloudResolve', { requestId, status: 'cancel' });
            return;
        }
        // 请求编号会在会话间重复，只有当前这一轮尚未结束的选择可以生效。
        const choice = this.snapshotChoice = { requestId, handler: this.conflict };
        let status = 'cancel';
        try {
            const answer = await choice.handler.choose(playerId, local, cloud);
            if (answer === 'local' || answer === 'cloud') status = answer;
        } catch { /* 宿主无法校验或展示时保留两份存档。 */ }
        if (this.snapshotChoice !== choice) return;
        this.snapshotChoice = undefined;
        this.session?.send('cloudResolve', { requestId, status });
    }

    private endSnapshotChoice(): void {
        const choice = this.snapshotChoice;
        this.snapshotChoice = undefined;
        try { choice?.handler.dismiss(); }
        catch { /* 宿主界面可能已经销毁，仍须完成断连或重新绑定。 */ }
    }
}
