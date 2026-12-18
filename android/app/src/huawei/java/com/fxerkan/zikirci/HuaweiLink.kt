package com.fxerkan.zikirci

import android.content.Context
import com.huawei.wearengine.HiWear
import com.huawei.wearengine.auth.AuthCallback
import com.huawei.wearengine.auth.Permission
import com.huawei.wearengine.device.Device
import com.huawei.wearengine.p2p.Message
import com.huawei.wearengine.p2p.P2pClient
import com.huawei.wearengine.p2p.Receiver
import com.huawei.wearengine.p2p.SendCallback
import org.json.JSONObject

/**
 * Phone side of the Huawei watch link (Wear Engine P2P), compiled only in builds
 * with android/huawei.properties (see huawei/watch/README.md). It reuses
 * WearSync, so a Huawei watch follows the same protocol as Wear OS:
 *
 *  watch -> phone  {"type":"ops","ops":[...]}           -> WearSync.onOps
 *  phone -> watch  {"type":"state", v, rev, snapshot, acked}  <- WearSync.pushState
 *
 * The Wear Engine class and method names follow Huawei's published sample; the
 * Huawei Health app must be installed and the user must allow the permission.
 */
object HuaweiLink {
    @Volatile private var client: P2pClient? = null
    @Volatile private var device: Device? = null
    @Volatile private var started = false

    @JvmStatic fun start(c: Context) {
        if (started) return
        started = true
        val app = c.applicationContext
        WearSync.extra = { ctx, json -> send(ctx, json) }
        try {
            HiWear.getAuthClient(app).requestPermission(object : AuthCallback {
                override fun onOk(permissions: Array<Permission>) = connect(app)
                override fun onCancel() { started = false }
            }, Permission.DEVICE_MANAGER)
        } catch (e: Throwable) { started = false }
    }

    private fun connect(c: Context) {
        HiWear.getDeviceClient(c).bondedDevices.addOnSuccessListener { list ->
            val d = list?.firstOrNull { it.isConnected } ?: list?.firstOrNull() ?: return@addOnSuccessListener
            device = d
            val p2p = HiWear.getP2pClient(c)
                .setPeerPkgName(c.getString(R.string.huawei_watch_pkg))
                .setPeerFingerPrint(c.getString(R.string.huawei_watch_fingerprint))
            client = p2p
            p2p.registerReceiver(d, Receiver { msg -> onMessage(c, msg) })
        }
    }

    private fun onMessage(c: Context, msg: Message) {
        val text = try { String(msg.data, Charsets.UTF_8) } catch (e: Exception) { return }
        val obj = try { JSONObject(text) } catch (e: Exception) { return }
        if (obj.optString("type") == "ops") WearSync.onOps(c, (obj.optJSONArray("ops") ?: org.json.JSONArray()).toString())
    }

    private fun send(c: Context, stateJson: String) {
        val p2p = client ?: return
        val d = device ?: return
        val body = try { JSONObject(stateJson).put("type", "state").toString() } catch (e: Exception) { return }
        val msg = Message.Builder().setPayload(body.toByteArray(Charsets.UTF_8)).build()
        p2p.send(d, msg, object : SendCallback {
            override fun onSendResult(resultCode: Int) {}
            override fun onSendProgress(progress: Long) {}
        })
    }
}
