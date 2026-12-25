package com.zihozium.mateunjari

import android.Manifest
import android.app.PendingIntent
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

class PushService : FirebaseMessagingService() {
    override fun onNewToken(token: String) {
        Push.saveToken(this, token)
        Push.onNewToken?.invoke()
    }

    /** 앱이 화면에 떠 있을 때만 여기로 와요. 꺼져 있을 때는 시스템이 알림을 띄워요. */
    override fun onMessageReceived(message: RemoteMessage) {
        val notice = message.notification ?: return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) return
        Push.createChannel(this)
        val open = Intent(this, MainActivity::class.java)
            .putExtra(Push.EXTRA_TAB, message.data["tab"] ?: "off")
            .putExtra(Push.EXTRA_POLL, message.data["pollId"])
            .putExtra(Push.EXTRA_TEAM, message.data["team"])
            .putExtra(Push.EXTRA_ACT, message.data["act"])
            .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        val pending = PendingIntent.getActivity(
            this, (notice.tag ?: "").hashCode(), open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val built = NotificationCompat.Builder(this, Push.CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_notify)
            .setContentTitle(notice.title)
            .setContentText(notice.body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(notice.body))
            .setContentIntent(pending)
            .setAutoCancel(true)
            .build()
        // 같은 링크의 알림은 꺼져 있을 때 온 것과 똑같이 하나로 겹쳐요
        NotificationManagerCompat.from(this).notify(notice.tag ?: message.data["pollId"] ?: Push.CHANNEL, 0, built)
    }
}
