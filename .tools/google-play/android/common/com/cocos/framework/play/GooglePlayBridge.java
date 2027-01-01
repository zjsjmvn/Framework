package com.cocos.framework.play;

import android.app.Activity;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.util.Log;

import com.cocos.lib.CocosHelper;
import com.cocos.lib.JsbBridgeWrapper;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/** 一个 Activity 绑定一个 JSB 通道。只在 UI 线程操作 SDK，响应在游戏线程派发。 */
public final class GooglePlayBridge {
    private static final String TAG = "GooglePlayBridge";
    private final Activity activity;
    private final String channel;
    private final Factory[] factories;
    private final List<Service> services = new ArrayList<>();
    private final JsbBridgeWrapper jsb = JsbBridgeWrapper.getInstance();
    private final JsbBridgeWrapper.OnScriptEventListener listener;
    private volatile boolean foreground;
    private volatile Session current;
    private boolean destroyed;

    /** 未启用的能力返回 null。只引用宿主选择的实现，其他 SDK 无需参加编译。 */
    public interface Factory {
        Service create(Activity activity, Session session, Bundle config, JSONObject start) throws JSONException;
    }

    public interface Service {
        default void start() {}
        default void pause() {}
        default void resume() {}
        boolean handle(String type, String id, JSONObject request) throws JSONException;
        void destroy();
    }

    /** SDK 回调持有创建它的会话。旧请求即使在重连后完成，也不能发给新会话。 */
    public final class Session {
        private final String id;

        private Session(String id) { this.id = id; }

        public boolean isForeground() { return foreground && current == this; }

        public void send(JSONObject payload) {
            if (current != this) return;
            try {
                String message = payload.put("session", id).toString();
                CocosHelper.runOnGameThread(() -> {
                    if (current == this) jsb.dispatchEventToScript(channel, message);
                });
            } catch (JSONException invalid) {
                Log.w(TAG, "平台响应格式错误");
            }
        }
    }

    public GooglePlayBridge(Activity activity, String channel, Factory... factories) {
        if (channel == null || channel.trim().isEmpty()) throw new IllegalArgumentException("channel");
        this.activity = activity;
        this.channel = channel;
        this.factories = factories.clone();
        listener = raw -> activity.runOnUiThread(() -> handle(raw));
        jsb.addScriptEventListener(channel, listener);
    }

    private void handle(String raw) {
        if (destroyed || raw == null) return;
        try {
            JSONObject request = new JSONObject(raw);
            String session = request.getString("session");
            if (session.isEmpty()) return;
            String type = request.getString("type");
            if ("start".equals(type)) {
                if (current == null || !session.equals(current.id)) open(session, request);
                return;
            }
            if (current == null || !session.equals(current.id)) return;
            if ("stop".equals(type)) {
                close();
                return;
            }
            String id = request.optString("requestId");
            try {
                for (Service service : services) {
                    if (service.handle(type, id, request)) return;
                }
            } catch (JSONException | RuntimeException error) {
                warn(error);
            }
            // SDK 未打包、初始化失败或参数不完整时，立即结束请求，不能让游戏一直等待。
            if (!id.isEmpty()) current.send(new JSONObject().put("type", type).put("requestId", id)
                .put("status", "unavailable").put("success", false));
        } catch (JSONException | RuntimeException error) {
            warn(error);
        }
    }

    private void open(String id, JSONObject request) {
        close();
        current = new Session(id);
        Bundle config;
        try {
            config = activity.getPackageManager().getApplicationInfo(
                activity.getPackageName(), PackageManager.GET_META_DATA).metaData;
        } catch (PackageManager.NameNotFoundException error) {
            warn(error);
            return;
        }
        for (Factory factory : factories) {
            Service service = null;
            try {
                service = factory.create(activity, current, config == null ? Bundle.EMPTY : config, request);
                if (service == null) continue;
                service.start();
                services.add(service);
            } catch (JSONException | RuntimeException error) {
                warn(error);
                if (service != null) release(service);
            }
        }
    }

    public void resume() {
        foreground = true;
        for (Service service : services) {
            try { service.resume(); } catch (RuntimeException error) { warn(error); }
        }
    }

    public void pause() {
        foreground = false;
        for (Service service : services) {
            try { service.pause(); } catch (RuntimeException error) { warn(error); }
        }
    }

    private static void warn(Exception error) {
        Log.w(TAG, "平台服务异常 " + error.getClass().getSimpleName());
    }

    private static void release(Service service) {
        try { service.destroy(); } catch (RuntimeException error) { warn(error); }
    }

    private void close() {
        current = null;
        for (Service service : services) release(service);
        services.clear();
    }

    public void destroy() {
        if (destroyed) return;
        destroyed = true;
        close();
        jsb.removeScriptEventListener(channel, listener);
    }
}
