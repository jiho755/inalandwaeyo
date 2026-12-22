package com.zihozium.mateunjari

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging

/**
 * 답 알림(FCM) 공통 부분. google-services.json 없이 만든 앱에서는 Firebase 가 시작되지 않아서,
 * Firebase 를 부르기 전에 늘 [configured] 로 확인해요.
 */
object Push {
    const val CHANNEL = "answers"
    const val EXTRA_TAB = "tab"
    private const val PREFS = "push"
    private const val KEY_TOKEN = "token"

    /** 화면이 켜져 있으면 새 토큰이 왔다고 알려 줘요. */
    var onNewToken: (() -> Unit)? = null

    fun configured(context: Context): Boolean = try {
        FirebaseApp.getApps(context).isNotEmpty()
    } catch (e: Exception) {
        false
    }

    fun createChannel(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val channel = NotificationChannel(
            CHANNEL,
            context.getString(R.string.push_channel_name),
            NotificationManager.IMPORTANCE_DEFAULT
        )
        channel.description = context.getString(R.string.push_channel_desc)
        context.getSystemService(NotificationManager::class.java)?.createNotificationChannel(channel)
    }

    fun saveToken(context: Context, token: String) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY_TOKEN, token).apply()
    }

    private fun savedToken(context: Context): String? =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_TOKEN, null)

    /** 토큰을 알려 줘요. 못 구하면 null 과 이유를 넘겨요. */
    fun token(context: Context, done: (String?, String) -> Unit) {
        if (!configured(context)) {
            done(null, "not-configured")
            return
        }
        try {
            FirebaseMessaging.getInstance().token.addOnCompleteListener { task ->
                val token = if (task.isSuccessful) task.result else savedToken(context)
                if (token != null) saveToken(context, token)
                done(token, "unavailable")
            }
        } catch (e: Exception) {
            done(savedToken(context), "unavailable")
        }
    }
}
