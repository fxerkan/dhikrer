package com.fxerkan.zikirci.wear

import android.content.Context
import android.os.Handler
import android.os.Looper
import com.fxerkan.zikirci.wear.core.Engine
import com.fxerkan.zikirci.wear.core.Feedback
import com.fxerkan.zikirci.wear.core.Op
import com.fxerkan.zikirci.wear.core.OpKind
import com.fxerkan.zikirci.wear.core.OpQueue
import com.fxerkan.zikirci.wear.core.Snapshot
import com.fxerkan.zikirci.wear.core.Zikir
import com.google.android.gms.wearable.DataMapItem
import com.google.android.gms.wearable.PutDataMapRequest
import com.google.android.gms.wearable.Wearable
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

/** Settings that belong to the watch only (not synced). */
data class WatchSettings(
    val tapHaptic: Boolean = true,
    val milestoneHaptic: Boolean = true,
    val crown: Boolean = true,        // rotating crown / bezel counts (backwards = undo)
    val buttons: Boolean = true,      // extra hardware buttons count
    val showControls: Boolean = false, // small undo + voice buttons on the counter page
    val keepOn: Boolean = false,      // keep the screen on while counting
    val theme: String = "",           // "" = same as the phone, else a Themes id
)

data class WatchUi(
    val view: Snapshot,
    val settings: WatchSettings,
    val pending: Int,
    val lastSync: Long,
)

/**
 * Everything the watch keeps: the phone's last snapshot, the unacknowledged
 * operations, and watch-only settings. Works fully offline; sync is a bonus.
 */
class WatchStore private constructor(private val ctx: Context) {
    private val prefs = ctx.getSharedPreferences("zikirci_watch", Context.MODE_PRIVATE)
    private val main = Handler(Looper.getMainLooper())
    private var base: Snapshot = loadBase()
    private val queue = OpQueue(Json.opsFrom(prefs.getString(K_OPS, "[]") ?: "[]"), newId = { UUID.randomUUID().toString() }, now = { System.currentTimeMillis() })
    private var settings = loadSettings()
    private var lastSync = prefs.getLong(K_SYNC, 0)

    private val _ui = MutableStateFlow(ui())
    val state: StateFlow<WatchUi> = _ui

    /** Set by the activity: plays the haptic for a count change. */
    var onFeedback: ((Feedback) -> Unit)? = null

    private val sealLater = Runnable { if (queue.seal()) { save(); send() } }

    private fun ui() = WatchUi(Engine.view(base, queue.all), settings, queue.all.size, lastSync)
    private fun refresh() { _ui.value = ui() }

    // ---------------------------------------------------------------- counting
    fun add(n: Int) {
        val before = _ui.value.view.active ?: return
        queue.add(before.id, n)
        val after = Engine.view(base, queue.all).zikirs.firstOrNull { it.id == before.id }
        save(); refresh()
        onFeedback?.invoke(Engine.feedback(before, after, base.milestones))
        main.removeCallbacks(sealLater)
        main.postDelayed(sealLater, 1500)
    }

    fun reset() = push(OpKind.RESET, active()?.id)
    fun setTarget(t: Int) = push(OpKind.SET_TARGET, active()?.id, target = t)
    fun select(id: String) = push(OpKind.SELECT, id)
    fun create(name: String, target: Int) = push(OpKind.CREATE, System.currentTimeMillis().toString(), target = target, name = name)

    fun next(step: Int) {
        val zs = _ui.value.view.zikirs
        if (zs.isEmpty()) return
        val i = zs.indexOfFirst { it.id == _ui.value.view.active?.id }
        select(zs[Math.floorMod(i + step, zs.size)].id)
    }

    fun active(): Zikir? = _ui.value.view.active

    private fun push(kind: OpKind, id: String?, target: Int = 0, name: String = "") {
        if (id == null) return
        main.removeCallbacks(sealLater)
        queue.push(kind, id, target, name)
        save(); refresh(); send()
    }

    /** Seal and send what is open (called when the app goes to the background). */
    fun flush() { main.removeCallbacks(sealLater); queue.seal(); save(); send() }

    fun updateSettings(f: (WatchSettings) -> WatchSettings) {
        settings = f(settings)
        prefs.edit().putString(K_SETTINGS, Json.settingsTo(settings)).apply()
        refresh()
    }

    // ---------------------------------------------------------------- sync
    private fun send() {
        try {
            val req = PutDataMapRequest.create(PATH_OPS)
            req.dataMap.putString("json", Json.opsTo(queue.sealed))
            Wearable.getDataClient(ctx).putDataItem(req.asPutDataRequest().setUrgent())
        } catch (e: Exception) { /* no phone / no Play services: keep counting offline */ }
    }

    /** Phone state arrived (listener service or startup read). */
    fun onState(json: String) {
        main.post {
            try {
                val msg = JSONObject(json)
                base = Json.snapshotFrom(msg.getJSONObject("snapshot"), msg.optLong("rev"))
                val acked = msg.optJSONArray("acked") ?: JSONArray()
                val before = queue.sealed.size
                queue.ack((0 until acked.length()).map { acked.getString(it) })
                lastSync = System.currentTimeMillis()
                prefs.edit().putString(K_BASE, msg.getJSONObject("snapshot").toString()).putLong(K_BASE_REV, base.rev).putLong(K_SYNC, lastSync).apply()
                save(); refresh()
                if (queue.sealed.size != before) send()
            } catch (e: Exception) {}
        }
    }

    /** Read the phone's latest state on start, in case an update came while we were closed. */
    fun pull() {
        try {
            Wearable.getDataClient(ctx).dataItems.addOnSuccessListener { items ->
                for (item in items) if (item.uri.path == PATH_STATE)
                    DataMapItem.fromDataItem(item).dataMap.getString("json")?.let { onState(it) }
                items.release()
            }
        } catch (e: Exception) {}
        send() // re-offer anything still unacknowledged
    }

    private fun save() { prefs.edit().putString(K_OPS, Json.opsTo(queue.all)).apply() }

    private fun loadBase(): Snapshot {
        val s = prefs.getString(K_BASE, null) ?: return Snapshot.defaults(java.util.Locale.getDefault().language.let { if (it in setOf("tr", "ar", "id", "hi", "zh")) it else "en" })
        return try { Json.snapshotFrom(JSONObject(s), prefs.getLong(K_BASE_REV, 0)) } catch (e: Exception) { Snapshot.defaults() }
    }

    private fun loadSettings() = try { Json.settingsFrom(prefs.getString(K_SETTINGS, null)) } catch (e: Exception) { WatchSettings() }

    companion object {
        const val PATH_STATE = "/zikirci/state"
        const val PATH_OPS = "/zikirci/ops"
        private const val K_BASE = "base"
        private const val K_BASE_REV = "baseRev"
        private const val K_OPS = "ops"
        private const val K_SETTINGS = "settings"
        private const val K_SYNC = "lastSync"

        @Volatile private var inst: WatchStore? = null
        fun get(c: Context): WatchStore = inst ?: synchronized(this) { inst ?: WatchStore(c.applicationContext).also { inst = it } }
    }
}

/** JSON on the wire (same shapes as assets/app/sync.js). */
object Json {
    fun opsTo(ops: List<Op>): String {
        val a = JSONArray()
        for (o in ops) {
            val j = JSONObject().put("id", o.id).put("t", o.t).put("kind", o.kind.wire).put("zikirId", o.zikirId)
            if (o.kind == OpKind.ADD) j.put("n", o.n)
            if (o.kind == OpKind.SET_TARGET || o.kind == OpKind.CREATE) j.put("target", o.target)
            if (o.kind == OpKind.CREATE) j.put("name", o.name)
            a.put(j)
        }
        return a.toString()
    }

    fun opsFrom(s: String): List<Op> = try {
        val a = JSONArray(s)
        (0 until a.length()).mapNotNull { i ->
            val j = a.getJSONObject(i)
            val kind = OpKind.of(j.optString("kind")) ?: return@mapNotNull null
            Op(j.getString("id"), j.optLong("t"), kind, j.optString("zikirId"), j.optInt("n"), j.optInt("target"), j.optString("name"))
        }
    } catch (e: Exception) { emptyList() }

    fun snapshotFrom(j: JSONObject, rev: Long): Snapshot {
        val zs = j.optJSONArray("zikirs") ?: JSONArray()
        val ms = j.optJSONObject("milestones")
        val enabled = if (ms == null) Snapshot.defaults().milestones
            else ms.keys().asSequence().filter { ms.optBoolean(it) }.mapNotNull { it.toIntOrNull() }.toSet()
        return Snapshot(
            activeId = j.opt("activeId")?.toString(),
            zikirs = (0 until zs.length()).map { i ->
                val z = zs.getJSONObject(i)
                Zikir(z.get("id").toString(), z.optString("name"), z.optInt("target"), z.optInt("count"),
                    z.optBoolean("pinned"), z.optInt("today"), z.optInt("week"))
            },
            lang = j.optString("lang", "tr"),
            dark = j.optBoolean("dark", true),
            accent = j.optString("accent"),
            theme = j.optString("theme", "nocturne"),
            haptic = j.optBoolean("haptic", true),
            milestones = enabled,
            rev = rev,
        )
    }

    fun settingsTo(s: WatchSettings): String = JSONObject()
        .put("tapHaptic", s.tapHaptic).put("milestoneHaptic", s.milestoneHaptic).put("crown", s.crown)
        .put("buttons", s.buttons).put("showControls", s.showControls).put("keepOn", s.keepOn).put("theme", s.theme).toString()

    fun settingsFrom(s: String?): WatchSettings {
        if (s == null) return WatchSettings()
        val j = JSONObject(s); val d = WatchSettings()
        return WatchSettings(j.optBoolean("tapHaptic", d.tapHaptic), j.optBoolean("milestoneHaptic", d.milestoneHaptic),
            j.optBoolean("crown", d.crown), j.optBoolean("buttons", d.buttons), j.optBoolean("showControls", d.showControls),
            j.optBoolean("keepOn", d.keepOn), j.optString("theme", d.theme))
    }
}
