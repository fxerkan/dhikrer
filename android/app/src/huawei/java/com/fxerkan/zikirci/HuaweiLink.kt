package com.fxerkan.zikirci

import android.app.Activity
import android.content.Context
import android.os.Handler
import android.os.Looper
import com.huawei.wearengine.HiWear
import com.huawei.wearengine.auth.AuthCallback
import com.huawei.wearengine.auth.Permission
import com.huawei.wearengine.common.WearEngineException
import com.huawei.wearengine.device.Device
import com.huawei.wearengine.p2p.Message
import com.huawei.wearengine.p2p.P2pClient
import com.huawei.wearengine.p2p.Receiver
import com.huawei.wearengine.p2p.SendCallback
import org.json.JSONArray
import org.json.JSONObject

/**
 * Phone side of the Huawei watch link (Wear Engine P2P), compiled only in builds
 * with android/huawei.properties (see huawei/watch/README.md). It reuses
 * WearSync, so a Huawei watch follows the same protocol as Wear OS:
 *
 *  watch -> phone  {"type":"ops","ops":[...]}                  -> WearSync.onOps
 *  phone -> watch  {"type":"state", v, rev, snapshot, acked}   <- WearSync.pushState,
 *                  shortened by WatchPacket (Wear Engine takes at most 1 KB per message)
 *
 * The Huawei Health app must be installed, signed in and paired with the watch, and the
 * user must allow "basic device information" once: only the Connect button in Settings
 * (watch-card.js) asks for it, never the app start.
 */
object HuaweiLink : WatchLink {
    private const val OK = 207 // Wear Engine: message delivered
    private val main = Handler(Looper.getMainLooper())
    private lateinit var app: Context
    private var client: P2pClient? = null
    private var device: Device? = null
    private var listeningTo: String? = null
    private var state = "checking"
    private var code = 0
    private var lastOut = 0L

    // One message at a time; while one is on its way only the newest state is kept.
    private var next: String? = null
    private var parts: List<String> = emptyList()
    private var sending = 0 // number of the current batch, 0 = idle
    private var batches = 0
    private var lastOps: Set<String> = emptySet() // ids in the watch's last message; it repeats what is not acknowledged

    @JvmStatic fun start(c: Context) {
        app = c.applicationContext
        WearSync.link = this
        refresh()
    }

    override fun status(): JSONObject = JSONObject().put("kind", "huawei").put("state", state).put("code", code)
        .put("name", device?.name ?: "").put("lastOut", lastOut)

    /** Look again: Huawei Health, permission, paired watch, our app on it. Never opens a dialog. */
    override fun refresh() = main.post {
        if (!installed("com.huawei.health")) return@post set("noHealth")
        guarded {
            HiWear.getAuthClient(app).checkPermission(Permission.DEVICE_MANAGER)
                .addOnSuccessListener { ok -> if (ok == true) findWatch() else set("needAuth") }
                .addOnFailureListener { fail(it) }
        }
    }.let { }

    /** Connect button: Huawei Health asks the user to allow access to the watch. */
    override fun connect(a: Activity) = main.post {
        guarded {
            HiWear.getAuthClient(a).requestPermission(object : AuthCallback {
                override fun onOk(permissions: Array<Permission>) { refresh() }
                override fun onCancel() { main.post { set("needAuth") } }
            }, Permission.DEVICE_MANAGER).addOnFailureListener { fail(it) }
        }
    }.let { }

    private fun findWatch() = guarded {
        HiWear.getDeviceClient(app).bondedDevices.addOnSuccessListener { list ->
            val d = list?.firstOrNull { it.isConnected } ?: list?.firstOrNull()
            device = d
            if (d == null) return@addOnSuccessListener set("noWatch")
            if (!d.isConnected) return@addOnSuccessListener set("disconnected")
            open(d)
        }.addOnFailureListener { fail(it) }
    }

    private fun open(d: Device) = guarded {
        val pkg = app.getString(R.string.huawei_watch_pkg)
        val p2p = client ?: HiWear.getP2pClient(app).setPeerPkgName(pkg)
            .setPeerFingerPrint(app.getString(R.string.huawei_watch_fingerprint)).also { client = it }
        p2p.isAppInstalled(d, pkg).addOnSuccessListener { there ->
            if (there != true) return@addOnSuccessListener set("noApp")
            if (listeningTo == d.uuid) { set("ready"); return@addOnSuccessListener }
            p2p.registerReceiver(d, Receiver { msg -> main.post { onMessage(msg) } })
                .addOnSuccessListener {
                    listeningTo = d.uuid
                    set("ready")
                    WearSync.lastState(app)?.let { s -> send(s) }
                }.addOnFailureListener { fail(it) }
        }.addOnFailureListener { fail(it) }
    }

    private fun onMessage(msg: Message) {
        val obj = try { JSONObject(String(msg.data, Charsets.UTF_8)) } catch (e: Exception) { return }
        if (obj.optString("type") != "ops") return
        if (state != "ready") set("ready") // the watch just talked to us
        val ops = obj.optJSONArray("ops") ?: JSONArray()
        lastOps = (0 until ops.length()).mapNotNull { ops.optJSONObject(it)?.optString("id") }.toSet()
        WearSync.onOps(app, ops.toString())
    }

    override fun send(stateJson: String) = main.post {
        next = stateJson
        if (sending == 0) sendNext()
    }.let { }

    private fun sendNext() {
        val s = next
        val d = device
        if (s == null || d == null || client == null || state != "ready") { sending = 0; return }
        next = null
        parts = try { WatchPacket.pack(s, lastOps) } catch (e: Exception) { emptyList() }
        sending = ++batches
        sendPart(d, sending, 0)
    }

    private fun sendPart(d: Device, batch: Int, i: Int) {
        if (batch != sending) return
        if (i >= parts.size) {
            if (parts.isNotEmpty()) lastOut = System.currentTimeMillis()
            return sendNext()
        }
        var answered = false
        fun done(result: Int) = main.post {
            if (answered || batch != sending) return@post
            answered = true
            code = if (result == OK) 0 else result
            // Not delivered (watch app closed, out of range): the watch asks again when it opens.
            if (result == OK) sendPart(d, batch, i + 1) else sendNext()
        }
        main.postDelayed({ done(19) }, 10_000) // no answer at all
        try {
            val msg = Message.Builder().setPayload(parts[i].toByteArray(Charsets.UTF_8)).build()
            client!!.send(d, msg, object : SendCallback {
                override fun onSendResult(resultCode: Int) { done(resultCode) }
                override fun onSendProgress(progress: Long) {}
            }).addOnFailureListener { e -> done((e as? WearEngineException)?.errorCode ?: 1) }
        } catch (e: Throwable) { done(1) }
    }

    private fun set(s: String, c: Int = 0) { state = s; code = c }

    private fun fail(e: Exception) {
        val c = (e as? WearEngineException)?.errorCode ?: 1
        set(when (c) {
            2 -> "noHealth"
            3 -> "logout"
            4 -> "noWatch"
            7 -> "healthTerms"
            8 -> "notApproved"
            9 -> "needAuth"
            14 -> "healthOld"
            15 -> "healthAsleep"
            16, 17 -> "disconnected"
            else -> if (installed("com.huawei.hwid")) "error" else "noHms"
        }, c)
    }

    private inline fun guarded(block: () -> Unit) { try { block() } catch (e: Throwable) { set("error", 1) } }

    private fun installed(pkg: String) = try { app.packageManager.getPackageInfo(pkg, 0); true } catch (e: Exception) { false }
}
