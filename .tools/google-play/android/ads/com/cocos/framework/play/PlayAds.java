package com.cocos.framework.play;

import android.app.Activity;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;

import com.google.android.gms.ads.AdError;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.FullScreenContentCallback;
import com.google.android.gms.ads.LoadAdError;
import com.google.android.gms.ads.MobileAds;
import com.google.android.gms.ads.interstitial.InterstitialAd;
import com.google.android.gms.ads.interstitial.InterstitialAdLoadCallback;
import com.google.android.gms.ads.rewarded.RewardedAd;
import com.google.android.gms.ads.rewarded.RewardedAdLoadCallback;
import com.google.android.ump.ConsentInformation;
import com.google.android.ump.ConsentRequestParameters;
import com.google.android.ump.UserMessagingPlatform;

import org.json.JSONException;
import org.json.JSONObject;

/** 仅在 Activity 主线程维护广告状态。广告资格、奖励数量和插屏频率由游戏决定。 */
public final class PlayAds implements GooglePlayBridge.Service {
    private static final String TAG = "PlayAds";
    private static final long CACHE_MS = 55 * 60_000L;
    private static final long SHOW_TIMEOUT_MS = 180_000L;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Activity activity;
    private final GooglePlayBridge.Session bridge;
    private final Slot reward;
    private final Slot interstitial;
    private ConsentInformation consent;
    private boolean awaitingForm;
    private boolean consentBusy;
    private boolean initializing;
    private boolean initialized;
    private boolean foreground = true;
    private boolean disabled;
    private boolean destroyed;
    private Showing showing;
    private int lastState = -1;

    public static GooglePlayBridge.Service create(Activity activity, GooglePlayBridge.Session bridge,
                                                  Bundle config, JSONObject start) {
        if (!start.optBoolean("ads")) return null;
        String reward = start.optBoolean("reward") ? config.getString("cocos.play.rewardUnit") : null;
        String interstitial = start.optBoolean("interstitial") ? config.getString("cocos.play.interstitialUnit") : null;
        PlayAds ads = new PlayAds(activity, reward, interstitial, bridge);
        ads.foreground = bridge.isForeground();
        ads.disabled = start.optBoolean("noAds");
        return ads;
    }

    @Override public boolean handle(String type, String id, JSONObject request) throws JSONException {
        switch (type) {
            case "ad": show(id, request.getString("format")); return true;
            case "privacy": privacy(); return true;
            case "disableAds": disable(); return true;
            default: return false;
        }
    }

    private PlayAds(Activity activity, String rewardUnit, String interstitialUnit, GooglePlayBridge.Session bridge) {
        this.activity = activity;
        this.bridge = bridge;
        reward = new Slot(rewardUnit);
        interstitial = new Slot(interstitialUnit);
    }

    @Override public void start() {
        if (destroyed) return;
        lastState = -1;
        if (consent == null) {
            consent = UserMessagingPlatform.getConsentInformation(activity);
            updateConsent();
        }
        refresh();
    }

    private void updateConsent() {
        if (destroyed || consentBusy) return;
        consentBusy = true;
        try {
            consent.requestConsentInfoUpdate(activity, new ConsentRequestParameters.Builder().build(),
                () -> {
                    if (destroyed) return;
                    awaitingForm = true;
                    refresh();
                }, error -> {
                    Log.w(TAG, "UMP 更新失败，错误码 " + error.getErrorCode());
                    consentFinished(true);
                });
        } catch (RuntimeException e) {
            consentFinished(true);
        }
    }

    private void consentFinished(boolean failed) {
        if (destroyed) return;
        consentBusy = false;
        if (failed && !consent.canRequestAds() && !disabled) {
            main.postDelayed(this::updateConsent, 60_000L);
        }
        refresh();
    }

    private boolean privacyRequired() {
        return consent != null && consent.getPrivacyOptionsRequirementStatus()
            == ConsentInformation.PrivacyOptionsRequirementStatus.REQUIRED;
    }

    void privacy() {
        if (!visible() || !privacyRequired() || consentBusy || showing != null) return;
        // 用户可能改变授权。清空两种缓存，同时作废仍在加载的旧请求。
        reward.clear();
        interstitial.clear();
        consentBusy = true;
        publish();
        try {
            UserMessagingPlatform.showPrivacyOptionsForm(activity, error -> consentFinished(error != null));
        } catch (RuntimeException e) {
            consentFinished(true);
        }
    }

    private boolean visible() {
        return foreground && !destroyed && !activity.isFinishing() && !activity.isDestroyed();
    }

    private boolean allowed() {
        return visible() && !disabled && !consentBusy && consent != null && consent.canRequestAds()
            && showing == null;
    }

    private void refresh() {
        if (destroyed || consent == null) return;
        if (awaitingForm && visible()) {
            awaitingForm = false;
            try {
                UserMessagingPlatform.loadAndShowConsentFormIfRequired(activity,
                    error -> consentFinished(error != null));
            } catch (RuntimeException e) {
                consentFinished(true);
            }
        }
        if (allowed()) {
            if (initialized) {
                reward.preload();
                interstitial.preload();
            } else if (!initializing) {
                initializing = true;
                new Thread(() -> {
                    try {
                        MobileAds.initialize(activity.getApplicationContext(), status -> main.post(() -> {
                            initialized = true;
                            refresh();
                        }));
                    } catch (RuntimeException e) {
                        Log.w(TAG, "MobileAds 初始化失败", e);
                        main.post(() -> {
                            initializing = false;
                            if (!destroyed && !disabled) main.postDelayed(this::refresh, 60_000L);
                        });
                    }
                }, "AdMobInit").start();
            }
        }
        publish();
    }

    @Override public void pause() {
        foreground = false;
        // 全屏广告与落地页可能覆盖游戏很久，等待关闭期间暂停兜底计时。
        if (showing != null) main.removeCallbacks(showing);
        publish();
    }

    @Override public void resume() {
        foreground = true;
        if (showing != null) {
            main.removeCallbacks(showing);
            main.postDelayed(showing, SHOW_TIMEOUT_MS);
        }
        refresh();
    }

    void disable() {
        disabled = true;
        reward.clear();
        interstitial.clear();
        if (showing != null) showing.complete(false);
        publish();
    }

    @Override public void destroy() {
        destroyed = true;
        disable();
        main.removeCallbacksAndMessages(null);
    }

    private interface Ad { void show(Showing callback); }

    /** 每个广告位只持有一条未展示的广告。重试、过期和加载超时共用同一个定时器。 */
    private final class Slot implements Runnable {
        final String unit;
        Ad cached;
        long nextLoad;
        int attempts;
        int generation;

        Slot(String unit) { this.unit = unit; }

        boolean ready() {
            return cached != null && SystemClock.elapsedRealtime() < nextLoad;
        }

        void clear() {
            generation++;
            main.removeCallbacks(this);
            cached = null;
            nextLoad = 0;
        }

        @Override public void run() { refresh(); }

        void schedule(long delayMs) {
            nextLoad = SystemClock.elapsedRealtime() + delayMs;
            main.removeCallbacks(this);
            main.postDelayed(this, delayMs);
        }

        void preload() {
            if (unit == null || unit.isEmpty() || SystemClock.elapsedRealtime() < nextLoad) return;
            clear();
            final int request = generation;
            schedule(90_000L);
            try {
                AdRequest params = new AdRequest.Builder().build();
                if (this == reward) {
                    RewardedAd.load(activity, unit, params, new RewardedAdLoadCallback() {
                        @Override public void onAdLoaded(RewardedAd ad) {
                            loaded(request, callback -> {
                                ad.setFullScreenContentCallback(callback);
                                ad.show(activity, item -> callback.earned = true);
                            });
                        }
                        @Override public void onAdFailedToLoad(LoadAdError error) { loaded(request, null); }
                    });
                } else {
                    InterstitialAd.load(activity, unit, params, new InterstitialAdLoadCallback() {
                        @Override public void onAdLoaded(InterstitialAd ad) {
                            loaded(request, callback -> {
                                ad.setFullScreenContentCallback(callback);
                                ad.show(activity);
                            });
                        }
                        @Override public void onAdFailedToLoad(LoadAdError error) { loaded(request, null); }
                    });
                }
            } catch (RuntimeException e) {
                loaded(request, null);
            }
        }

        void loaded(int request, Ad ad) {
            if (generation != request) return;
            generation++;
            cached = ad;
            if (ad == null) {
                schedule(5_000L << Math.min(6, attempts++));
            } else {
                attempts = 0;
                schedule(CACHE_MS);
            }
            publish();
        }
    }

    void show(String requestId, String format) {
        if (showing != null && showing.requestId.equals(requestId)) return;
        Slot slot = "reward".equals(format) ? reward : "interstitial".equals(format) ? interstitial : null;
        if (slot == null || !allowed() || !slot.ready()) {
            result(requestId, false);
            refresh();
            return;
        }
        Ad ad = slot.cached;
        slot.clear();
        Showing callback = new Showing(requestId, slot == reward);
        showing = callback;
        publish();
        main.postDelayed(callback, SHOW_TIMEOUT_MS);
        try {
            ad.show(callback);
        } catch (RuntimeException e) {
            callback.complete(false);
        }
    }

    private final class Showing extends FullScreenContentCallback implements Runnable {
        final String requestId;
        final boolean rewarded;
        boolean earned;

        Showing(String requestId, boolean rewarded) {
            this.requestId = requestId;
            this.rewarded = rewarded;
        }

        @Override public void run() { complete(false); }
        @Override public void onAdFailedToShowFullScreenContent(AdError error) { complete(false); }
        @Override public void onAdDismissedFullScreenContent() { complete(!rewarded || earned); }

        void complete(boolean success) {
            if (showing != this) return;
            main.removeCallbacks(this);
            showing = null;
            result(requestId, success);
            refresh();
        }
    }

    private void publish() {
        if (destroyed) return;
        boolean video = allowed() && reward.ready();
        boolean next = allowed() && interstitial.ready();
        boolean privacy = privacyRequired();
        int state = (video ? 1 : 0) | (next ? 2 : 0) | (privacy ? 4 : 0);
        if (lastState == state) return;
        lastState = state;
        if ((activity.getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            Log.d(TAG, "reward=" + video + ", interstitial=" + next + ", privacy=" + privacy);
        }
        try {
            bridge.send(new JSONObject().put("type", "ads").put("reward", video)
                .put("interstitial", next).put("privacy", privacy));
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }

    private void result(String requestId, boolean success) {
        try {
            bridge.send(new JSONObject().put("type", "ad").put("requestId", requestId).put("success", success));
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }
}
