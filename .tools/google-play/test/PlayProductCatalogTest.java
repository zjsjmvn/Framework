package com.cocos.framework.play;

import java.util.HashMap;
import java.util.Map;

/** 只依赖 JDK，可在没有 Android SDK 的环境验证商品策略。 */
public final class PlayProductCatalogTest {
    public static void main(String[] args) {
        Map<String, Object> products = new HashMap<>();
        Map<String, Object> types = new HashMap<>();
        reject(() -> new PlayProductCatalog(products, types));
        products.put("pass", "store.pass");
        products.put("refill", "store.refill");
        types.put("pass", "permanent");
        reject(() -> new PlayProductCatalog(products, types));
        types.put("refill", "consumable");
        PlayProductCatalog first = new PlayProductCatalog(products, types);
        if (!"pass".equals(first.idBySku.get("store.pass")) ||
                !"refill".equals(first.idBySku.get("store.refill")) ||
                !first.isPermanent("pass") || first.isPermanent("refill")) {
            throw new AssertionError("商品映射或确认策略错误");
        }
        reject(() -> first.isPermanent("unknown"));

        types.put("pass", "consumable");
        products.put("pass", "other.pass");
        PlayProductCatalog second = new PlayProductCatalog(products, types);
        if (!first.isPermanent("pass") || second.isPermanent("pass") ||
                first.idBySku.containsKey("other.pass") || second.idBySku.containsKey("store.pass")) {
            throw new AssertionError("不同会话的商品配置必须独立");
        }
        for (Object bad : new Object[] { "unknown", "", null, true }) {
            types.put("pass", bad);
            reject(() -> new PlayProductCatalog(products, types));
        }
        types.put("pass", "permanent");
        for (Object bad : new Object[] { "store.refill", "", " store.pass", null, 1 }) {
            products.put("pass", bad);
            reject(() -> new PlayProductCatalog(products, types));
        }
    }

    private static void reject(Runnable operation) {
        try {
            operation.run();
            throw new AssertionError("无效配置未被拒绝");
        } catch (IllegalArgumentException expected) {
            // 确保非法类型或未知商品不会默认为消耗品。
        }
    }
}
