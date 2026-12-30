package com.fxerkan.zikirci

import android.app.Activity
import android.content.Context
import android.webkit.JavascriptInterface
import com.google.android.gms.wearable.DataEvent
import com.google.android.gms.wearable.DataEventBuffer
import com.google.android.gms.wearable.DataMapItem
import com.google.android.gms.wearable.PutDataMapRequest
import com.google.android.gms.wearable.Wearable
import com.google.android.gms.wearable.WearableListenerService
import org.json.JSONArray
import org.json.JSONObject

/**
 * Phone side of the Wear OS sync (protocol: docs/watch.md, web side: assets/app/sync.js).
 *
 *  watch -> phone  data item /zikirci/ops    {"json": [op, op, ...]}   (the watch's whole unacked queue)
 *  phone -> watch  data item /zikirci/state  {"json": {v, rev, snapshot, acked}}
 *
 * The web app owns the real data. While it is closed, ops are kept here
 * (prefs "zikirci_wear"), applied to the last snapshot so the watch sees
 * the right numbers at once, and acknowledged. When the web app runs it takes
 * the kept ops, applies them for real (with statistics) and pushes a fresh
 * snapshot. Ops carry unique ids, so nothing is counted twice.
 *
 * Phones without Google Play services (e.g. Huawei) simply never get events;
 * every call here fails quietly.
 */
object WearSync {
    const val PATH_STATE = "/zikirci/state"
    const val PATH_OPS = "/zikirci/ops"
    private const val PREFS = "zikirci_wear"
    private const val K_PENDING = "pending"
    private const val K_STATE = "state"
    private const val K_ACKED = "acked"
    private const val K_LAST_IN = "lastIn"

    private fun prefs(c: Context) = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    /** Second watch transport (Huawei Wear Engine, src/huawei); gets every state push. */
    @Volatile var link: WatchLink? = null

    fun lastState(c: Context): String? = prefs(c).getString(K_STATE, null)

    // ---- for the watch card in Settings (assets/app/watch-card.js)
    @Volatile private var wearNames = ""
    fun status(c: Context): String = JSONObject()
        .put("huawei", link?.status() ?: JSONObject.NULL)
        .put("wear", wearNames)
        .put("lastIn", prefs(c).getLong(K_LAST_IN, 0)).toString()

    /** Look for watches again; the answers show up in status(). */
    fun refresh(c: Context) {
        link?.refresh()
        try {
            Wearable.getNodeClient(c.applicationContext).connectedNodes
                .addOnSuccessListener { l -> wearNames = l.joinToString(", ") { it.displayName } }
                .addOnFailureListener { wearNames = "" }
        } catch (e: Exception) { /* no Play services */ }
    }

    /** Send the snapshot (built by sync.js) to every connected watch. */
    fun pushState(c: Context, json: String) {
        prefs(c).edit().putString(K_STATE, json).apply()
        try {
            val req = PutDataMapRequest.create(PATH_STATE)
            req.dataMap.putString("json", json)
            Wearable.getDataClient(c.applicationContext).putDataItem(req.asPutDataRequest().setUrgent())
        } catch (e: Exception) { /* no Play services / no watch */ }
        try { link?.send(json) } catch (e: Exception) {}
    }

    /** Return and clear the ops kept while the web app was closed. */
    @Synchronized fun takePending(c: Context): String? {
        val p = prefs(c)
        val s = p.getString(K_PENDING, null) ?: return null
        p.edit().remove(K_PENDING).apply()
        return s
    }

    /** Called by the listener service with the watch's current queue. */
    @Synchronized fun onOps(c: Context, json: String) {
        val incoming = try { JSONArray(json) } catch (e: Exception) { return }
        val p = prefs(c)
        val acked = LinkedHashSet<String>()
        try { val a = JSONArray(p.getString(K_ACKED, "[]")); for (i in 0 until a.length()) acked.add(a.getString(i)) } catch (e: Exception) {}
        val pending = try { JSONArray(p.getString(K_PENDING, "[]")) } catch (e: Exception) { JSONArray() }
        val have = HashSet<String>()
        for (i in 0 until pending.length()) have.add(pending.optJSONObject(i)?.optString("id") ?: "")
        val fresh = ArrayList<JSONObject>()
        for (i in 0 until incoming.length()) {
            val op = incoming.optJSONObject(i) ?: continue
            val id = op.optString("id")
            if (id.isEmpty()) continue
            if (id !in have && id !in acked) { pending.put(op); have.add(id); fresh.add(op) }
            acked.add(id)
        }
        while (acked.size > 400) acked.remove(acked.first())
        p.edit().putString(K_PENDING, pending.toString()).putString(K_ACKED, JSONArray(acked.toList()).toString())
            .putLong(K_LAST_IN, System.currentTimeMillis()).apply()

        if (MainActivity.isAlive()) MainActivity.pullWatchOps()
        // Answer the watch now from the cached snapshot so it shows the right numbers;
        // a running web app sends its own fuller snapshot right after.
        val stateJson = p.getString(K_STATE, null) ?: return
        try {
            val msg = JSONObject(stateJson)
            val snap = msg.getJSONObject("snapshot")
            for (op in fresh.sortedBy { it.optLong("t") }) applyToSnapshot(snap, op)
            msg.put("rev", System.currentTimeMillis())
            msg.put("acked", JSONArray(acked.toList().takeLast(200)))
            pushState(c, msg.toString())
        } catch (e: Exception) {}
    }

    /** Same rules as sync.js applyTo(), on the snapshot only (statistics wait for the app). */
    fun applyToSnapshot(snap: JSONObject, op: JSONObject) {
        val zs = snap.optJSONArray("zikirs") ?: return
        val zid = op.optString("zikirId")
        var z: JSONObject? = null
        for (i in 0 until zs.length()) { val x = zs.getJSONObject(i); if (x.optString("id") == zid) { z = x; break } }
        when (op.optString("kind")) {
            "add" -> if (z != null) {
                val n = op.optInt("n"); val count = z.optInt("count"); val target = z.optInt("target")
                if (op.has("to")) {
                    z.put("count", maxOf(0, op.optInt("to")))
                    if (n > 0) { z.put("today", z.optInt("today") + n); z.put("week", z.optInt("week") + n) }
                } else if (n > 0) {
                    val k = if (target > 0) minOf(n, maxOf(0, target - count)) else n
                    z.put("count", count + k); z.put("today", z.optInt("today") + k); z.put("week", z.optInt("week") + k)
                } else if (n < 0) z.put("count", maxOf(0, count + n))
            }
            "reset" -> z?.put("count", 0)
            "setTarget" -> z?.put("target", maxOf(0, op.optInt("target")))
            "select" -> if (z != null) snap.put("activeId", z.opt("id"))
            "create" -> if (z == null && op.optString("name").isNotEmpty()) {
                val id: Any = zid.toLongOrNull() ?: zid
                zs.put(JSONObject().put("id", id).put("name", op.optString("name").take(60))
                    .put("target", maxOf(0, op.optInt("target"))).put("count", 0).put("pinned", false).put("today", 0).put("week", 0))
                snap.put("activeId", id)
            }
        }
    }
}

/** A watch transport next to the Data Layer (HuaweiLink). */
interface WatchLink {
    fun send(stateJson: String)
    fun refresh()
    fun connect(a: Activity)
    fun status(): JSONObject
}

/** JS interface "ZikirWear" used by assets/app/sync.js and watch-card.js. */
class WearBridge(private val a: Activity) {
    private val c = a.applicationContext
    @JavascriptInterface fun watchStatus(): String = WearSync.status(c)
    @JavascriptInterface fun refreshWatch() = WearSync.refresh(c)
    @JavascriptInterface fun connectWatch() { WearSync.link?.connect(a) }
    @JavascriptInterface fun pushState(json: String) = WearSync.pushState(c, json)
    @JavascriptInterface fun takePending(): String? = WearSync.takePending(c)
}

/** Receives the watch's op queue, even when the app is not running. */
class WearListenerService : WearableListenerService() {
    override fun onDataChanged(events: DataEventBuffer) {
        for (e in events) {
            if (e.type != DataEvent.TYPE_CHANGED) continue
            val item = e.dataItem
            if (item.uri.path != WearSync.PATH_OPS) continue
            val json = DataMapItem.fromDataItem(item).dataMap.getString("json") ?: continue
            WearSync.onOps(applicationContext, json)
        }
    }
}
