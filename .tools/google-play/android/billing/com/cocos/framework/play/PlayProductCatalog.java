package com.cocos.framework.play;

import java.util.Collections;
import java.util.HashMap;
import java.util.Map;

/** 一次会话内的商品映射。目录有歧义时整批拒绝，避免把永久权益当作消耗品。 */
final class PlayProductCatalog {
    final Map<String, String> idBySku;
    private final Map<String, Boolean> permanentById = new HashMap<>();

    PlayProductCatalog(Map<String, ?> products, Map<String, ?> productTypes) {
        if (products.isEmpty() || !products.keySet().equals(productTypes.keySet())) {
            throw new IllegalArgumentException("商品与类型必须一一对应");
        }
        Map<String, String> ids = new HashMap<>();
        for (Map.Entry<String, ?> product : products.entrySet()) {
            String id = product.getKey();
            Object sku = product.getValue();
            Object kind = productTypes.get(id);
            if (!validId(id) || !(sku instanceof String) || !validId((String) sku) ||
                    ids.put((String) sku, id) != null) {
                throw new IllegalArgumentException("商品编号或 SKU 无效或重复");
            }
            if (!"permanent".equals(kind) && !"consumable".equals(kind)) {
                throw new IllegalArgumentException("未声明有效的商品类型");
            }
            permanentById.put(id, "permanent".equals(kind));
        }
        idBySku = Collections.unmodifiableMap(ids);
    }

    private static boolean validId(String value) {
        return value != null && !value.isEmpty() && value.equals(value.trim());
    }

    boolean isPermanent(String productId) {
        Boolean value = permanentById.get(productId);
        if (value == null) throw new IllegalArgumentException("未知商品");
        return value;
    }
}
