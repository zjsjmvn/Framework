package com.cocos.framework.play;

import android.util.Base64;

import com.android.billingclient.api.Purchase;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.MessageDigest;
import java.security.PublicKey;
import java.security.Signature;
import java.security.spec.X509EncodedKeySpec;
import java.util.List;
import java.util.Map;

/** 只有验签成功的单件订单才会进入内存。原始令牌仅用于向 Play 确认或消费。 */
final class PlayBillingReceipt {
    final String productId;
    final String transactionId;
    final String token;
    final boolean acknowledged;

    private PlayBillingReceipt(String productId, Purchase purchase) throws GeneralSecurityException {
        this.productId = productId;
        acknowledged = purchase.isAcknowledged();
        token = purchase.getPurchaseToken();
        byte[] hash = MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8));
        StringBuilder hex = new StringBuilder(64);
        for (byte b : hash) {
            hex.append(Character.forDigit((b >>> 4) & 15, 16)).append(Character.forDigit(b & 15, 16));
        }
        transactionId = hex.toString();
    }

    static PublicKey parseKey(String base64) {
        if (base64 == null || base64.trim().isEmpty()) return null;
        try {
            byte[] encoded = Base64.decode(base64, Base64.DEFAULT);
            return KeyFactory.getInstance("RSA").generatePublic(new X509EncodedKeySpec(encoded));
        } catch (GeneralSecurityException | IllegalArgumentException invalid) {
            return null;
        }
    }

    static String productId(Purchase purchase, Map<String, String> idBySku) {
        List<Purchase.Product> items = purchase.getProductsList();
        if (items.size() != 1 || items.get(0).getQuantity() != 1) return null;
        return idBySku.get(items.get(0).getProductId());
    }

    static PlayBillingReceipt verify(Purchase purchase, PublicKey key, String packageName,
                                     Map<String, String> idBySku) {
        if (key == null || purchase.getPurchaseState() != Purchase.PurchaseState.PURCHASED ||
                !packageName.equals(purchase.getPackageName()) || purchase.getPurchaseToken().isEmpty() ||
                purchase.getSignature() == null || purchase.isSuspended()) return null;
        String id = productId(purchase, idBySku);
        if (id == null) return null;
        try {
            // Play 对原始回执使用的签名算法。必须保留原始 JSON 的字节序列。
            Signature signature = Signature.getInstance("SHA1withRSA");
            signature.initVerify(key);
            signature.update(purchase.getOriginalJson().getBytes(StandardCharsets.UTF_8));
            if (!signature.verify(Base64.decode(purchase.getSignature(), Base64.DEFAULT))) return null;
            return new PlayBillingReceipt(id, purchase);
        } catch (GeneralSecurityException | IllegalArgumentException invalid) {
            return null;
        }
    }
}
