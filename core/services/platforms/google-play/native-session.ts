/** 由宿主注入 JSB 事件桥，框架模块不直接访问引擎。 */
export interface GooglePlayBridge {
    addNativeEventListener(event: string, receive: (data: string) => void): void;
    removeNativeEventListener(event: string, receive: (data: string) => void): void;
    dispatchEventToNative(event: string, data: string): void;
}

export type Message = Record<string, unknown>;
type Request = 'purchase' | 'finish' | 'ad' | 'cloudLoad' | 'cloudSave';
// JS 重新加载时 Activity 可能还存活，单独递增的序号会与上一轮重合。
const runtimeId = Date.now().toString(36);
let generation = 0;

/** 每个原生通道同时只允许一个活动会话。重新连接需要创建新实例。 */
export class NativeSession {
    private readonly id = runtimeId + '-' + ++generation;
    private started = false;
    private sequence = 0;
    private readonly requests = new Map<string, { type: Request; done(data: Message): void }>();

    constructor(private readonly bridge: GooglePlayBridge, private readonly channel: string,
        private notify: ((event: Message) => void) | undefined) {}

    start(options: Message): boolean {
        try {
            this.bridge.addNativeEventListener(this.channel, this.receive);
            this.started = true;
            return this.send('start', options);
        } catch { return false; }
    }

    send(type: string, fields: Message = {}): boolean {
        if (!this.started) return false;
        try {
            this.bridge.dispatchEventToNative(this.channel, JSON.stringify({ ...fields, type, session: this.id }));
            return true;
        } catch { return false; }
    }

    request(type: Request, fields: Message, timeoutSeconds: number): Promise<Message> {
        if (!this.started) return Promise.resolve({});
        return new Promise(resolve => {
            const requestId = String(++this.sequence);
            const done = (value: Message) => {
                clearInterval(timer);
                this.requests.delete(requestId);
                resolve(value);
            };
            // 原生 SDK 自带超时。桥接丢失的兜底计时按游戏运行秒数累计，暂停时不扣除。
            let remaining = timeoutSeconds;
            const timer = setInterval(() => { if (--remaining <= 0) done({}); }, 1000);
            this.requests.set(requestId, { type, done });
            if (!this.send(type, { ...fields, requestId })) done({});
        });
    }

    private readonly receive = (raw: string) => {
        if (!this.notify) return;
        let data: Message;
        try { data = JSON.parse(raw); } catch { return; }
        if (!data || data.session !== this.id || typeof data.type !== 'string') return;
        const pending = typeof data.requestId === 'string' && this.requests.get(data.requestId);
        if (pending && pending.type === data.type) pending.done(data);
        else this.notify(data); // 冲突选档等主动事件也会带 requestId。
    };

    close(): void {
        if (!this.notify) return;
        this.notify = undefined;
        this.send('stop');
        this.started = false;
        try { this.bridge.removeNativeEventListener(this.channel, this.receive); }
        catch { /* 原生桥销毁后可能无法解绑，提前清空回调，避免保留宿主引用。 */ }
        this.requests.forEach(request => request.done({}));
    }
}
