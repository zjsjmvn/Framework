package com.cocos.framework.play;

import android.app.Activity;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;

import com.android.billingclient.api.AcknowledgePurchaseParams;
import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClient.BillingResponseCode;
import com.android.billingclient.api.BillingClient.ProductType;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.ConsumeParams;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.ProductDetails.OneTimePurchaseOfferDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryPurchasesParams;

import org.json.JSONException;
import org.json.JSONObject;

import java.security.PublicKey;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Map;

/** 每个 Activity 只维护一个 BillingClient。所有会话状态和桥接消息都在主线程处理。 */
public final class PlayBilling implements GooglePlayBridge.Service {
    private final Activity activity;
    private final GooglePlayBridge.Session bridge;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final PublicKey key;
    private final PlayProductCatalog catalog;
    private final Map<String, String> prices = new HashMap<>();
    private final Map<String, PlayBillingReceipt> orders = new HashMap<>();
    private final Map<String, String> finished = new HashMap<>();
    private final Map<String, List<String>> finishing = new HashMap<>();
    private BillingClient client;
    private Flow active;
    private boolean destroyed;
    private int catalogVersion;
    private int retries;

    private static final class Flow {
        final String requestId;
        final String productId;
        final String price;
        boolean launched;

        Flow(String requestId, String productId, String price) {
            this.requestId = requestId;
            this.productId = productId;
            this.price = price;
        }
    }

    public static GooglePlayBridge.Service create(Activity activity, GooglePlayBridge.Session bridge,
                                                  Bundle config, JSONObject start) throws JSONException {
        JSONObject products = start.optJSONObject("products");
        if (products == null || products.length() == 0) return null;
        try {
            PlayProductCatalog catalog = new PlayProductCatalog(
                fields(products), fields(start.optJSONObject("productTypes")));
            return new PlayBilling(activity, bridge, config.getString("cocos.play.licenseKey"), catalog);
        } catch (IllegalArgumentException invalid) {
            android.util.Log.w("PlayBilling", "商品目录无效，已禁用购买");
            return null;
        }
    }

    private static Map<String, Object> fields(JSONObject values) throws JSONException {
        Map<String, Object> map = new HashMap<>();
        if (values != null) {
            for (Iterator<String> ids = values.keys(); ids.hasNext();) {
                String id = ids.next();
                map.put(id, values.get(id));
            }
        }
        return map;
    }

    private PlayBilling(Activity activity, GooglePlayBridge.Session bridge, String publicKey,
                        PlayProductCatalog catalog) {
        this.activity = activity;
        this.bridge = bridge;
        this.catalog = catalog;
        key = PlayBillingReceipt.parseKey(publicKey);
    }

    @Override public boolean handle(String type, String id, JSONObject request) throws JSONException {
        switch (type) {
            case "purchase":
                purchase(id, request.getString("productId"));
                return true;
            case "finish":
                finish(id, request.getString("productId"), request.getString("transactionId"));
                return true;
            default:
                return false;
        }
    }

    private void send(String type, Object... pairs) {
        if (destroyed) return;
        Map<String, Object> message = new HashMap<>();
        message.put("type", type);
        for (int i = 0; i < pairs.length; i += 2) message.put((String) pairs[i], pairs[i + 1]);
        bridge.send(new JSONObject(message));
    }

    @Override public void start() {
        if (destroyed || client != null) return;
        if (key == null) {
            android.util.Log.w("PlayBilling", "未配置有效的 Play 许可公钥，已禁用购买");
            send("catalog", "prices", new JSONObject());
            return;
        }
        client = BillingClient.newBuilder(activity)
            .setListener((result, purchases) -> ui.post(() -> updated(result.getResponseCode(), purchases)))
            .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
            .enableAutoServiceReconnection()
            .build();
        resume();
    }

    @Override public void resume() {
        if (destroyed || client == null) return;
        retries = 0;
        ui.removeCallbacks(retry);
        sync();
    }

    private final Runnable retry = this::sync;

    private void retryLater() {
        if (destroyed || retries >= 5) return;
        ui.removeCallbacks(retry);
        ui.postDelayed(retry, 2000L << retries++);
    }

    private void sync() {
        if (destroyed || client == null) return;
        try {
            connectOrRefresh();
        } catch (RuntimeException e) {
            retryLater();
        }
    }

    private void connectOrRefresh() {
        if (!client.isReady()) {
            if (client.getConnectionState() == BillingClient.ConnectionState.CONNECTING) return;
            client.startConnection(new BillingClientStateListener() {
                @Override public void onBillingSetupFinished(BillingResult result) {
                    ui.post(() -> {
                        if (result.getResponseCode() == BillingResponseCode.OK) sync();
                        else retryLater();
                    });
                }
                @Override public void onBillingServiceDisconnected() {
                    ui.post(PlayBilling.this::retryLater);
                }
            });
            return;
        }
        if (active == null) queryCatalog(null);
        queryOwned();
    }

    private void queryOwned() {
        QueryPurchasesParams params = QueryPurchasesParams.newBuilder().setProductType(ProductType.INAPP).build();
        client.queryPurchasesAsync(params, (result, purchases) -> ui.post(() -> {
            if (destroyed) return;
            if (result.getResponseCode() != BillingResponseCode.OK) {
                retryLater();
                return;
            }
            for (Purchase purchase : purchases) {
                // 支付页关闭时 onResume 可能早于主动购买回调，交给回调或超时后的重查处理。
                if (active != null && active.productId.equals(PlayBillingReceipt.productId(purchase, catalog.idBySku))) continue;
                deliver(purchase, null);
            }
        }));
    }

    private void purchase(String requestId, String productId) {
        Flow flow = new Flow(requestId, productId, prices.get(productId));
        if (destroyed || client == null || active != null || flow.price == null || !client.isReady()) {
            respond(flow, "failed", "");
            if (!destroyed && client != null && active == null) resume();
            return;
        }
        for (PlayBillingReceipt order : orders.values()) {
            if (order.productId.equals(productId)) {
                respond(flow, "pending", "");
                return;
            }
        }
        active = flow;
        ui.postDelayed(timeout, 120_000);
        // 只缓存展示价，下单前重新查询详情和 offer token。价格有变需玩家再次确认。
        try {
            queryCatalog(flow);
        } catch (RuntimeException e) {
            respond(flow, "failed", "");
            retryLater();
        }
    }

    private void queryCatalog(Flow flow) {
        int version = ++catalogVersion;
        List<QueryProductDetailsParams.Product> products = new ArrayList<>();
        for (String sku : catalog.idBySku.keySet()) {
            products.add(QueryProductDetailsParams.Product.newBuilder()
                .setProductId(sku).setProductType(ProductType.INAPP).build());
        }
        QueryProductDetailsParams params = QueryProductDetailsParams.newBuilder().setProductList(products).build();
        client.queryProductDetailsAsync(params, (result, details) -> ui.post(() -> {
            if (destroyed || version != catalogVersion || (flow != null && flow != active)) return;
            prices.clear();
            ProductDetails selected = null;
            if (result.getResponseCode() == BillingResponseCode.OK) {
                for (ProductDetails product : details.getProductDetailsList()) {
                    String id = catalog.idBySku.get(product.getProductId());
                    OneTimePurchaseOfferDetails offer = product.getOneTimePurchaseOfferDetails();
                    if (id == null || offer == null || offer.getRentalDetails() != null ||
                            offer.getPreorderDetails() != null || offer.getFormattedPrice().isEmpty()) continue;
                    prices.put(id, offer.getFormattedPrice());
                    if (flow != null && id.equals(flow.productId)) selected = product;
                }
            } else retryLater();
            send("catalog", "prices", new JSONObject(prices));
            if (flow == null) return;
            if (selected == null || !flow.price.equals(prices.get(flow.productId)) ||
                    activity.isFinishing() || activity.isDestroyed() || !activity.hasWindowFocus()) {
                respond(flow, "failed", "");
                return;
            }
            launch(flow, selected);
        }));
    }

    private void launch(Flow flow, ProductDetails product) {
        try {
            BillingFlowParams.ProductDetailsParams.Builder item =
                BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(product);
            String token = product.getOneTimePurchaseOfferDetails().getOfferToken();
            if (token != null && !token.isEmpty()) item.setOfferToken(token);
            BillingFlowParams params = BillingFlowParams.newBuilder()
                .setProductDetailsParamsList(Collections.singletonList(item.build())).build();
            flow.launched = true;
            int code = client.launchBillingFlow(activity, params).getResponseCode();
            if (code != BillingResponseCode.OK) updated(code, null);
        } catch (RuntimeException e) {
            respond(flow, "failed", "");
            retryLater();
        }
    }

    private final Runnable timeout = () -> {
        if (destroyed || active == null) return;
        respond(active, active.launched ? "pending" : "failed", "");
        resume();
    };

    private void respond(Flow flow, String status, String transactionId) {
        if (flow == active) {
            ui.removeCallbacks(timeout);
            active = null;
        }
        PlayBillingReceipt order = orders.get(transactionId);
        send("purchase", "requestId", flow.requestId, "status", status, "productId", flow.productId,
                "transactionId", transactionId, "acknowledged", order != null && order.acknowledged);
    }

    private void updated(int code, List<Purchase> purchases) {
        if (destroyed) return;
        if (code != BillingResponseCode.OK || purchases == null || purchases.isEmpty()) {
            if (active != null && active.launched) {
                respond(active, code == BillingResponseCode.USER_CANCELED ? "cancelled" : "failed", "");
            }
            if (code == BillingResponseCode.ITEM_ALREADY_OWNED) sync();
            else if (code != BillingResponseCode.USER_CANCELED) retryLater();
            return;
        }
        for (Purchase purchase : purchases) {
            // 同一次通知也可能包含外部购买或更早的待付款订单。
            boolean matches = active != null && active.launched &&
                    active.productId.equals(PlayBillingReceipt.productId(purchase, catalog.idBySku));
            deliver(purchase, matches ? active : null);
        }
    }

    private void deliver(Purchase purchase, Flow flow) {
        if (purchase.getPurchaseState() == Purchase.PurchaseState.PENDING) {
            if (flow != null) respond(flow, "pending", "");
            return;
        }
        PlayBillingReceipt order = PlayBillingReceipt.verify(purchase, key, activity.getPackageName(), catalog.idBySku);
        if (order == null) {
            if (flow != null) respond(flow, "failed", "");
            return;
        }
        String id = order.transactionId;
        if (finished.containsKey(id) || orders.containsKey(id)) return;
        orders.put(id, order);
        if (flow != null) respond(flow, "verified", id);
        else send("restore", "status", "verified", "productId", order.productId,
                "transactionId", id, "acknowledged", order.acknowledged);
    }

    /** 游戏存档成功后才会调用。重复请求复用同一次 Play 操作。 */
    private void finish(String requestId, String productId, String transactionId) {
        PlayBillingReceipt order = orders.get(transactionId);
        if (order == null || !order.productId.equals(productId)) {
            send("finish", "requestId", requestId, "success", productId.equals(finished.get(transactionId)));
            return;
        }
        List<String> waiters = finishing.get(transactionId);
        if (waiters != null) {
            waiters.add(requestId);
            return;
        }
        finishing.put(transactionId, new ArrayList<>(Collections.singletonList(requestId)));
        ui.postAtTime(() -> finished(order, false), order, SystemClock.uptimeMillis() + 35_000);
        try {
            if (catalog.isPermanent(order.productId)) {
                if (order.acknowledged) {
                    finished(order, true);
                    return;
                }
                AcknowledgePurchaseParams params = AcknowledgePurchaseParams.newBuilder()
                    .setPurchaseToken(order.token).build();
                client.acknowledgePurchase(params, result ->
                    ui.post(() -> finished(order, result.getResponseCode() == BillingResponseCode.OK)));
            } else {
                ConsumeParams params = ConsumeParams.newBuilder().setPurchaseToken(order.token).build();
                client.consumeAsync(params, (result, token) -> ui.post(() ->
                    finished(order, result.getResponseCode() == BillingResponseCode.OK && order.token.equals(token))));
            }
        } catch (RuntimeException e) {
            finished(order, false);
        }
    }

    private void finished(PlayBillingReceipt order, boolean success) {
        String id = order.transactionId;
        if (destroyed || orders.get(id) != order) return;
        ui.removeCallbacksAndMessages(order);
        orders.remove(id);
        if (success) finished.put(id, order.productId);
        else retryLater(); // 重新查询并验签，应用按交易号去重后重试确认。
        for (String requestId : finishing.remove(id)) {
            send("finish", "requestId", requestId, "success", success);
        }
    }

    @Override public void destroy() {
        destroyed = true;
        ui.removeCallbacksAndMessages(null);
        active = null;
        orders.clear();
        finished.clear();
        finishing.clear();
        if (client != null) client.endConnection();
        client = null;
    }
}
