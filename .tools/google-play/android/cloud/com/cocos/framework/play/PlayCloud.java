package com.cocos.framework.play;

import android.app.Activity;
import android.content.pm.ApplicationInfo;
import android.os.SystemClock;
import android.util.Log;

import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.games.AnnotatedData;
import com.google.android.gms.games.PlayGames;
import com.google.android.gms.games.PlayersClient;
import com.google.android.gms.games.SnapshotsClient;
import com.google.android.gms.games.SnapshotsClient.DataOrConflict;
import com.google.android.gms.games.SnapshotsClient.SnapshotConflict;
import com.google.android.gms.games.snapshot.Snapshot;
import com.google.android.gms.games.snapshot.SnapshotMetadata;
import com.google.android.gms.games.snapshot.SnapshotMetadataBuffer;
import com.google.android.gms.games.snapshot.SnapshotMetadataChange;
import com.google.android.gms.tasks.Task;
import com.google.android.gms.tasks.TaskCompletionSource;
import com.google.android.gms.tasks.Tasks;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicLong;

/** 每个游戏会话串行访问一个 Play Games 快照。冲突选择交给游戏界面。 */
public final class PlayCloud implements GooglePlayBridge.Service {
    public interface SnapshotFormat {
        String slot();
        void validate(String playerId, String data) throws JSONException;
    }

    private static final String TAG = "PlayCloud";
    private final Activity activity;
    private final GooglePlayBridge.Session bridge;
    private final String slot;
    private final SnapshotFormat format;
    private final boolean enabled;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private volatile Request active;
    // 仅由 Android 主线程登记和清理。工作线程只等待本次选择的 Task。
    private Choice pending;

    private static final class Choice {
        private static final AtomicLong sequence = new AtomicLong();
        final String id = "conflict-" + sequence.incrementAndGet();
        final TaskCompletionSource<String> answer = new TaskCompletionSource<>();
    }

    /** 槽名和数据契约由宿主提供。每个会话固定使用同一槽名。 */
    public static GooglePlayBridge.Factory snapshots(SnapshotFormat format) {
        return (activity, bridge, config, start) -> start.optBoolean("cloud")
            ? new PlayCloud(activity, bridge, config.getString("com.google.android.gms.games.APP_ID"), format)
            : null;
    }

    @Override public boolean handle(String type, String id, JSONObject request) {
        switch (type) {
            case "cloudLoad":
            case "cloudSave": request(type, id, request); return true;
            case "cloudResolve": resolve(id, request.optString("status")); return true;
            case "cloudRestored": Log.i(TAG, "restore applied"); return true;
            default: return false;
        }
    }

    @Override public void pause() { cancelChoice(); }

    private PlayCloud(Activity activity, GooglePlayBridge.Session bridge, String projectId, SnapshotFormat format) {
        this.activity = activity;
        this.bridge = bridge;
        this.format = format;
        slot = format.slot();
        if (slot == null || slot.trim().isEmpty()) throw new IllegalArgumentException("slot");
        enabled = (activity.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) == 0 &&
                projectId != null && projectId.matches("[1-9][0-9]*");
    }

    void request(String type, String id, JSONObject input) {
        Request request = new Request(type, id, input);
        if (!enabled || active != null) {
            Log.i(TAG, enabled ? "busy" : "disabled");
            bridge.send(request.failure());
            return;
        }
        active = request;
        worker.execute(request);
    }

    @Override public void destroy() {
        active = null;
        cancelChoice();
        worker.shutdownNow();
    }

    void resolve(String id, String status) {
        if (pending == null || !pending.id.equals(id)) return;
        boolean valid = active != null && SystemClock.elapsedRealtime() < active.deadline && bridge.isForeground() &&
                ("local".equals(status) || "cloud".equals(status));
        endChoice(pending, valid ? status : "cancel");
    }

    void cancelChoice() {
        if (pending != null) endChoice(pending, "cancel");
    }

    private void endChoice(Choice choice, String status) {
        if (pending != choice) return;
        pending = null;
        choice.answer.trySetResult(status);
        bridge.send(message("cloudConflictEnd", choice.id));
    }

    private static JSONObject message(String type, String id) {
        try {
            return new JSONObject().put("type", type).put("requestId", id);
        } catch (JSONException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    private final class Request implements Runnable {
        private final String type;
        private final String id;
        private final JSONObject input;
        private final boolean writing;
        private final long deadline;
        private SnapshotsClient snapshots;
        private PlayersClient players;
        private String player;
        private String stage = "start";

        Request(String type, String id, JSONObject input) {
            this.type = type;
            this.id = id;
            this.input = input;
            writing = "cloudSave".equals(type);
            deadline = SystemClock.elapsedRealtime() + 80_000;
        }

        private JSONObject response(String status) {
            try {
                return message(type, id).put("status", status);
            } catch (JSONException impossible) {
                throw new IllegalStateException(impossible);
            }
        }

        private JSONObject failure() { return response("unavailable"); }

        @Override public void run() {
            JSONObject result;
            try {
                checkTime();
                result = access();
            } catch (Exception error) {
                Throwable cause = error instanceof ExecutionException ? error.getCause() : error;
                String code = cause instanceof ApiException ? Integer.toString(((ApiException) cause).getStatusCode())
                        : cause == null ? "unknown" : cause.getClass().getSimpleName();
                Log.w(TAG, type + " stage=" + stage + " error=" + code);
                result = failure();
            }
            JSONObject reply = result;
            activity.runOnUiThread(() -> {
                if (active != this) return;
                active = null;
                bridge.send(reply);
            });
        }

        private long checkTime() throws TimeoutException {
            long remaining = deadline - SystemClock.elapsedRealtime();
            if (active != this || remaining <= 0) throw new TimeoutException();
            return remaining;
        }

        private <T> T await(Task<T> task) throws InterruptedException, ExecutionException, TimeoutException {
            return Tasks.await(task, checkTime(), TimeUnit.MILLISECONDS);
        }

        private JSONObject access() throws Exception {
            // SDK 在启动时自动认证。查询失败不主动弹登录界面。
            stage = "auth";
            boolean signedIn = await(PlayGames.getGamesSignInClient(activity).isAuthenticated()).isAuthenticated();
            Log.i(TAG, "authenticated=" + signedIn);
            if (!signedIn) return failure();
            players = PlayGames.getPlayersClient(activity);
            player = await(players.getCurrentPlayerId());
            if (player == null || player.isEmpty()) return failure();
            if (writing) {
                stage = "validate";
                if (!player.equals(input.getString("playerId"))) return failure();
                format.validate(player, input.getString("data"));
            }
            snapshots = PlayGames.getSnapshotsClient(activity);
            stage = "refresh";
            // 强制刷新元数据。离线缓存、权限失败和读取失败不能被解释为空档。
            Task<AnnotatedData<SnapshotMetadataBuffer>> refresh = snapshots.load(true);
            AnnotatedData<SnapshotMetadataBuffer> listed;
            try {
                listed = await(refresh);
            } catch (InterruptedException | TimeoutException stop) {
                refresh.addOnSuccessListener(result -> result.get().release());
                throw stop;
            }
            boolean exists = false;
            boolean refreshPending = false;
            SnapshotMetadataBuffer entries = listed.get();
            try {
                if (listed.isStale()) return failure();
                for (int i = 0; i < entries.getCount(); i++) {
                    if (slot.equals(entries.get(i).getUniqueName())) {
                        exists = true;
                        refreshPending = entries.get(i).hasChangePending();
                        Log.i(TAG, "refresh pending=" + refreshPending);
                        break;
                    }
                }
            } finally {
                entries.release();
            }
            checkPlayer();
            if (!exists && !writing) {
                Log.i(TAG, "load bytes=0");
                return response("ok").put("playerId", player).put("data", "");
            }
            stage = "open";
            Snapshot snapshot = open(!exists);
            try {
                stage = "read";
                String current = read(snapshot);
                if (exists && current.isEmpty()) throw new IOException();
                checkPlayer();
                if (!writing) {
                    boolean openPending = snapshot.getMetadata().hasChangePending();
                    return response("ok").put("playerId", player).put("data", current)
                            .put("pending", refreshPending || openPending);
                }
                if (!input.getString("expected").equals(current)) {
                    return response("conflict").put("playerId", player).put("data", current);
                }
                stage = "write";
                String data = input.getString("data");
                byte[] bytes = data.getBytes(StandardCharsets.UTF_8);
                if (!snapshot.getSnapshotContents().writeBytes(bytes)) throw new IOException();
                checkPlayer();
                stage = "commit";
                Task<SnapshotMetadata> commit = snapshots.commitAndClose(snapshot, SnapshotMetadataChange.EMPTY_CHANGE);
                snapshot = null;
                SnapshotMetadata metadata = await(commit);
                Log.i(TAG, "save ok bytes=" + bytes.length + " pending=" + metadata.hasChangePending());
                return response("ok").put("playerId", player);
            } finally {
                discard(snapshot);
            }
        }

        private void checkPlayer() throws Exception {
            checkTime();
            if (!player.equals(await(players.getCurrentPlayerId()))) throw new IllegalStateException();
            checkTime();
        }

        private Snapshot open(boolean create) throws Exception {
            Task<DataOrConflict<Snapshot>> task = snapshots.open(slot, create, SnapshotsClient.RESOLUTION_POLICY_MANUAL);
            for (int attempt = 0; ; attempt++) {
                DataOrConflict<Snapshot> result;
                try {
                    result = await(task);
                } catch (InterruptedException | TimeoutException stop) {
                    task.addOnSuccessListener(this::discardLate);
                    throw stop;
                }
                if (!result.isConflict()) return result.getData();
                stage = "resolve";
                SnapshotConflict conflict = result.getConflict();
                Snapshot server = conflict.getSnapshot();
                Snapshot other = conflict.getConflictingSnapshot();
                try {
                    if (attempt >= 3) throw new IOException();
                    String first = read(server);
                    String second = read(other);
                    String answer = first.equals(second) ? "cloud" : ask(second, first);
                    if ("cancel".equals(answer)) throw new IOException();
                    checkPlayer();
                    if (!bridge.isForeground()) throw new IOException();
                    boolean keepServer = "cloud".equals(answer);
                    task = snapshots.resolveConflict(conflict.getConflictId(), keepServer ? server : other);
                    if (keepServer) server = null;
                    else other = null;
                } finally {
                    discard(server);
                    discard(other);
                }
            }
        }

        private String read(Snapshot snapshot) throws Exception {
            if (!player.equals(snapshot.getMetadata().getOwner().getPlayerId())) throw new IOException();
            byte[] bytes = snapshot.getSnapshotContents().readFully();
            String data = StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes)).toString();
            if (!data.isEmpty()) format.validate(player, data);
            Log.i(TAG, "read bytes=" + bytes.length);
            return data;
        }

        private String ask(String local, String cloud) throws Exception {
            checkTime();
            Choice choice = new Choice();
            JSONObject event = message("cloudConflict", choice.id).put("playerId", player)
                    .put("local", local).put("cloud", cloud);
            activity.runOnUiThread(() -> {
                if (active != this || pending != null || !bridge.isForeground() || activity.isDestroyed() ||
                        activity.isFinishing() || SystemClock.elapsedRealtime() >= deadline || choice.answer.getTask().isComplete()) {
                    choice.answer.trySetResult("cancel");
                    return;
                }
                pending = choice;
                bridge.send(event);
            });
            try {
                String answer = await(choice.answer.getTask());
                checkTime();
                return answer;
            } finally {
                // 截止时间沿用本次读写请求，超时或销毁后迟到的选择一律失效。
                choice.answer.trySetResult("cancel");
                activity.runOnUiThread(() -> endChoice(choice, "cancel"));
            }
        }

        private void discardLate(DataOrConflict<Snapshot> result) {
            if (result.isConflict()) {
                discard(result.getConflict().getSnapshot());
                discard(result.getConflict().getConflictingSnapshot());
            } else discard(result.getData());
        }

        private void discard(Snapshot snapshot) {
            if (snapshot == null) return;
            try {
                if (!snapshot.getSnapshotContents().isClosed()) snapshots.discardAndClose(snapshot);
            } catch (RuntimeException ignored) {
                Log.w(TAG, "discard failed");
            }
        }
    }
}
