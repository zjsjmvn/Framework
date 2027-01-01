import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GooglePlayBridge, GooglePlayClient } from '../../core/services/platforms/google-play/google-play-client';

type Listener = (raw: string) => void;

class Native implements GooglePlayBridge {
    readonly messages: Record<string, any>[] = [];
    readonly listeners = new Map<string, Set<Listener>>();
    addNativeEventListener(channel: string, listener: Listener) {
        if (!this.listeners.has(channel)) this.listeners.set(channel, new Set());
        this.listeners.get(channel)!.add(listener);
    }
    removeNativeEventListener(channel: string, listener: Listener) {
        this.listeners.get(channel)?.delete(listener);
    }
    dispatchEventToNative(channel: string, raw: string) {
        this.messages.push({ channel, ...JSON.parse(raw) });
    }
    get last() { return this.messages[this.messages.length - 1]; }
    reply(message: Record<string, unknown>, { channel, session } = this.last) {
        this.listeners.get(channel)?.forEach(receive => receive(JSON.stringify({ session, ...message })));
    }
}

test('两个应用可以独立选择通道、商品映射和平台能力', () => {
    const native = new Native();
    const shop = new GooglePlayClient({
        channel: 'shop', products: [
            { id: 'ticket', sku: 'ticket.pack', kind: 'consumable' },
            { id: 'premium', kind: 'permanent' },
        ],
    });
    const cloud = new GooglePlayClient({ channel: 'progress', cloud: true, rewardPlacement: 'retry' });
    assert.ok(shop.connect(native));
    assert.ok(cloud.connect(native, true));
    const [a, b] = native.messages;
    assert.notEqual(a.session, b.session);
    assert.deepEqual(a, {
        type: 'start', channel: 'shop', session: a.session, noAds: false, ads: false, reward: false,
        interstitial: false, cloud: false, products: { ticket: 'ticket.pack', premium: 'premium' },
        productTypes: { ticket: 'consumable', premium: 'permanent' },
    });
    assert.deepEqual(b, {
        type: 'start', channel: 'progress', session: b.session, noAds: true, ads: true, reward: true,
        interstitial: false, cloud: true, products: {}, productTypes: {},
    });
    shop.dispose();
    cloud.dispose();
});

test('配置错误在发起支付前被发现，避免发错货或错误消耗永久权益', () => {
    const item = { id: 'a', sku: 'sku1', kind: 'permanent' } as const;
    assert.throws(() => new GooglePlayClient({ channel: ' ' }));
    assert.throws(() => new GooglePlayClient({ channel: 'store', rewardPlacement: ' ' }));
    for (const other of [{ id: '' }, { sku: ' ' }, { sku: 'sku2' }, { id: 'second' }]) {
        assert.throws(() => new GooglePlayClient({ channel: 'store', products: [item, { ...item, ...other }] }));
    }
    assert.throws(() => new GooglePlayClient({ channel: 'store', products: [{ ...item, kind: 'unknown' as any }] }));
});

test('云档只接收匹配会话、请求和玩家的应答，桥断开或超时保留本地进度', async t => {
    t.mock.timers.enable({ apis: ['setInterval'] });
    const native = new Native();
    const client = new GooglePlayClient({ channel: 'cloud', cloud: true });
    client.connect(native);
    const load = client.cloudLoad();
    const first = native.last;
    const value = { playerId: 'P', status: 'ok', data: 'saved', pending: true };
    native.reply({ ...first, ...value, session: 'old', data: 'expired' });
    native.reply({ ...first, ...value, type: 'cloudSave', data: 'wrong' });
    native.reply({ ...first, ...value });
    assert.deepEqual(await load, value);
    const save = client.cloudSave('P', 'saved', 'new');
    native.reply({ ...native.last, playerId: 'Q', status: 'ok' });
    assert.deepEqual(await save, { status: 'unavailable' });
    const conflict = client.cloudSave('P', 'saved', 'new');
    native.reply({ ...native.last, status: 'conflict', data: 'later' });
    assert.deepEqual(await conflict, { status: 'conflict', playerId: 'P', data: 'later' });
    const timeout = client.cloudLoad();
    t.mock.timers.tick(90000);
    assert.deepEqual(await timeout, { status: 'unavailable' });
    const interrupted = client.cloudLoad();
    client.connect(undefined);
    assert.deepEqual(await interrupted, { status: 'unavailable' });
    assert.equal(native.listeners.get('cloud')?.size, 0);
    assert.deepEqual(await client.cloudLoad(), { status: 'unavailable' });
});

test('重连保留选档订阅，旧界面迟到的选择不能回答新会话的同号请求', async () => {
    const native = new Native();
    const client = new GooglePlayClient({ channel: 'cloud', cloud: true });
    let dismissed = 0;
    const choices: ((choice: 'cloud' | 'local') => void)[] = [];
    client.onSnapshotConflict({
        choose: () => new Promise(resolve => choices.push(resolve)),
        dismiss() {
            dismissed++;
            throw new Error('旧场景已经销毁');
        },
    });
    const conflict = { type: 'cloudConflict', requestId: '1', playerId: 'P', local: 'A', cloud: 'B' };
    client.connect(native);
    native.reply(conflict);
    client.connect(native);
    assert.equal(dismissed, 1);
    native.reply(conflict);
    assert.equal(choices.length, 2);
    choices[0]('local');
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(native.last.type, 'start');
    choices[1]('cloud');
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(native.last.type, 'cloudResolve');
    assert.equal(native.last.status, 'cloud');
    client.dispose();
    client.connect(native);
    native.reply(conflict);
    assert.equal(native.last.status, 'cancel');
    client.dispose();
});

test('只向本机商品目录内有价格的商品下单，确认权利与停用广告由不同配置控制', async () => {
    const native = new Native();
    const client = new GooglePlayClient({
        channel: 'store', interstitialPlacement: 'end',
        products: [{ id: 'chapter', kind: 'permanent' }, { id: 'plus', kind: 'permanent', disablesAds: true }],
    });
    const order = { status: 'verified' as const, productId: 'chapter', acknowledged: false, transactionId: '1'.repeat(64) };
    const restored: string[] = [];
    client.onRestore(item => restored.push(item.productId));
    client.connect(native);
    native.reply({ type: 'restore', ...order, transactionId: 'invalid' });
    native.reply({ type: 'restore', ...order, productId: 'unknown' });
    native.reply({ type: 'restore', ...order });
    assert.deepEqual(restored, ['chapter']);
    assert.equal((await client.purchase('chapter')).status, 'failed');
    native.reply({ type: 'catalog', prices: { unknown: '$1', chapter: '$3', plus: ' ' } });
    assert.equal(client.price('unknown'), undefined);
    assert.equal(client.price('chapter'), '$3');
    assert.equal(client.price('plus'), undefined);
    const purchase = client.purchase('chapter');
    assert.equal(native.last.type, 'purchase');
    assert.equal((await client.purchase('chapter')).status, 'failed');
    native.reply({ ...native.last, ...order });
    assert.deepEqual(await purchase, order);
    for (const productId of ['chapter', 'plus']) {
        const finish = client.finish({ ...order, productId });
        assert.equal(native.last.type, 'finish');
        native.reply({ ...native.last, success: true });
        await finish;
    }
    assert.deepEqual(native.messages.map(m => m.type), ['start', 'purchase', 'finish', 'disableAds', 'finish']);
    client.dispose();
});

test('仅激励广告的客户端忽略未开启的功能，旧广告结束不会释放新会话的展示锁', async () => {
    const native = new Native();
    const client = new GooglePlayClient({ channel: 'ads', rewardPlacement: 'retry' });
    const ready = { type: 'ads', reward: true, interstitial: true, privacy: true };
    client.connect(native);
    assert.equal(await client.preloadRewardVideo(), false);
    native.reply(ready);
    assert.equal(await client.preloadRewardVideo(), true);
    assert.equal((await client.showRewardVideo('wrong')).success, false);
    assert.equal((await client.showInterstitial('end')).success, false);
    assert.equal((await client.cloudLoad()).status, 'unavailable');
    assert.equal((await client.cloudSave('p', '', 'value')).status, 'unavailable');
    assert.equal((await client.purchase('plus')).status, 'failed');
    await assert.rejects(client.finish({ productId: 'plus', transactionId: '1'.repeat(64) }));
    assert.equal(native.messages.length, 1);
    const first = client.showRewardVideo('retry');
    const old = native.last;
    native.reply({ ...old, success: true });
    client.connect(native);
    assert.equal(native.listeners.get('ads')?.size, 1);
    assert.equal(await client.preloadRewardVideo(), false);
    native.reply(ready);
    const second = client.showRewardVideo('retry');
    native.reply({ ...old, success: true });
    assert.equal((await first).success, false);
    assert.equal(client.isShowingRewardVideo, true);
    native.reply(ready);
    assert.equal((await client.showRewardVideo('retry')).success, false);
    native.reply({ ...native.last, success: false });
    assert.equal((await second).success, false);
    assert.equal(client.isShowingRewardVideo, false);
    const completed = client.showRewardVideo('retry');
    native.reply({ ...native.last, success: true });
    assert.equal((await completed).success, true);
    client.dispose();
    assert.equal(native.listeners.get('ads')?.size, 0);
});

test('原生桥注册、发送和解绑异常时立即返回失败，清理全部在途请求', async () => {
    const native = new Native();
    const client = new GooglePlayClient({
        channel: 'store', cloud: true, interstitialPlacement: 'end',
        products: [{ id: 'buy', kind: 'consumable' }],
    });
    const unavailable = () => { throw new Error('原生桥不可用'); };
    native.addNativeEventListener = unavailable;
    assert.equal(client.connect(native), false);
    native.addNativeEventListener = Native.prototype.addNativeEventListener;
    native.dispatchEventToNative = unavailable;
    assert.equal(client.connect(native), false);
    assert.equal(native.listeners.get('store')?.size, 0);
    native.dispatchEventToNative = Native.prototype.dispatchEventToNative;
    assert.ok(client.connect(native));
    native.reply({ type: 'ads', interstitial: true, privacy: true });
    assert.equal(await client.preloadInterstitial('end'), true);
    native.dispatchEventToNative = unavailable;
    assert.equal((await client.showInterstitial('end')).success, false);
    assert.equal(client.isShowingInterstitial, false);
    native.dispatchEventToNative = Native.prototype.dispatchEventToNative;
    native.reply({ type: 'catalog', prices: { buy: '€2' } });
    const purchase = client.purchase('buy');
    const load = client.cloudLoad();
    const finish = client.finish({ productId: 'buy', transactionId: '2'.repeat(64) });
    native.removeNativeEventListener = unavailable;
    client.dispose();
    client.dispose();
    await assert.rejects(finish);
    assert.equal((await load).status, 'unavailable');
    assert.equal((await purchase).status, 'failed');
    native.reply({ type: 'catalog', prices: { buy: '€3' } });
    assert.equal(client.price('buy'), undefined);
    assert.equal(client.privacyRequired, false);
    assert.equal(native.messages.filter(m => m.type === 'stop').length, 1);
});
