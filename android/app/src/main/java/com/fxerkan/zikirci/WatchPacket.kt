package com.fxerkan.zikirci

import org.json.JSONArray
import org.json.JSONObject

/**
 * Packs the phone's state message for watches whose link carries only short messages.
 * Huawei Wear Engine refuses P2P messages over 1 KB; the full state (whole snapshot + the
 * last 200 acknowledged op ids) is several KB.
 *
 *  1. Lean state: default values are left out (the watch reads a missing number as 0 and a
 *     missing flag as false) and only ids the watch sent recently are acknowledged.
 *     Fits one message for about ten dhikrs, and every watch app version understands it.
 *  2. Still too long: {"type":"part","k":rev,"i":0,"n":3,"d":"..."} pieces of that same JSON,
 *     which common/link.js on the watch joins again.
 */
object WatchPacket {
    const val MAX_BYTES = 1000 // Huawei's limit is 1 KB; leave a little room

    fun pack(stateJson: String, sentByWatch: Collection<String>, max: Int = MAX_BYTES): List<String> {
        val lean = lean(JSONObject(stateJson), sentByWatch).toString()
        if (size(lean) <= max) return listOf(lean)
        val key = JSONObject(lean).optLong("rev")
        // Pieces are cut by their escaped size, so the count is only known at the end:
        // reserve room for a three-digit count while cutting.
        val pieces = ArrayList<String>()
        var from = 0
        while (from < lean.length) {
            var to = from
            var used = size(part(key, 999, 999, ""))
            while (to < lean.length) {
                val n = if (Character.isHighSurrogate(lean[to]) && to + 1 < lean.length) 2 else 1
                val add = size(JSONObject.quote(lean.substring(to, to + n))) - 2
                if (used + add > max) break
                used += add; to += n
            }
            if (to == from) return emptyList() // max too small to carry anything
            pieces.add(lean.substring(from, to)); from = to
        }
        return pieces.mapIndexed { i, d -> part(key, i, pieces.size, d) }
    }

    private fun part(k: Long, i: Int, n: Int, d: String) =
        JSONObject().put("type", "part").put("k", k).put("i", i).put("n", n).put("d", d).toString()

    private fun size(s: String) = s.toByteArray(Charsets.UTF_8).size

    fun lean(state: JSONObject, sentByWatch: Collection<String>): JSONObject {
        val sn = state.optJSONObject("snapshot") ?: JSONObject()
        val out = JSONObject()
        for (k in listOf("activeId", "lang", "theme")) if (sn.has(k)) out.put(k, sn.get(k))
        val ms = JSONObject()
        sn.optJSONObject("milestones")?.let { m -> for (k in m.keys()) if (m.optBoolean(k)) ms.put(k, true) }
        out.put("milestones", ms)
        val zs = JSONArray()
        val src = sn.optJSONArray("zikirs") ?: JSONArray()
        for (i in 0 until src.length()) {
            val z = src.getJSONObject(i)
            val r = JSONObject().put("id", z.get("id")).put("name", z.optString("name"))
            for (k in listOf("target", "count", "today", "week")) if (z.optInt(k) != 0) r.put(k, z.optInt(k))
            if (z.optBoolean("pinned")) r.put("pinned", true)
            zs.put(r)
        }
        out.put("zikirs", zs)
        val acked = JSONArray()
        val all = state.optJSONArray("acked") ?: JSONArray()
        for (i in 0 until all.length()) if (all.getString(i) in sentByWatch) acked.put(all.getString(i))
        return JSONObject().put("type", "state").put("v", state.optInt("v", 1)).put("rev", state.optLong("rev"))
            .put("snapshot", out).put("acked", acked)
    }
}
