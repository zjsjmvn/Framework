const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

test('可导入的框架源码与资源保有完整且唯一的元数据身份', () => {
    const root = path.resolve(__dirname, '../..');
    const identities = new Map();
    function verify(asset) {
        const metaFile = asset + '.meta';
        assert.ok(fs.existsSync(metaFile), `资源缺少元数据：${path.relative(root, asset)}`);
        const metadata = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
        assert.match(metadata.uuid, /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i);
        assert.ok(!identities.has(metadata.uuid), `资源 UUID 重复：${path.relative(root, asset)}`);
        identities.set(metadata.uuid, asset);
        if (fs.statSync(asset).isDirectory()) {
            for (const entry of fs.readdirSync(asset, { withFileTypes: true })) {
                if (entry.name.startsWith('.')) continue;
                const child = path.join(asset, entry.name);
                if (entry.name.endsWith('.meta')) {
                    assert.ok(fs.existsSync(child.slice(0, -5)), `孤立元数据：${path.relative(root, child)}`);
                } else {
                    verify(child);
                }
            }
        }
    }
    for (const entry of ['runtime', 'cocos', 'core', 'libs', 'README.md', 'AGENTS.md']) verify(path.join(root, entry));
});
