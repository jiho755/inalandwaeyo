package com.zihozium.mateunjari

import android.animation.Keyframe
import android.animation.ObjectAnimator
import android.animation.PropertyValuesHolder
import android.animation.ValueAnimator
import android.os.SystemClock
import android.view.View
import androidx.core.view.doOnLayout
import androidx.core.view.doOnPreDraw

/**
 * 앱을 켤 때 화면을 덮는 로딩 화면이에요. 안드로이드 시작 화면이 사라진 자리를 바로 이어받아서,
 * 웹 화면을 불러오는 동안 하얀 화면이 보이지 않아요. 웹이 다 그려지고 [minMs]가 지나면 걷어요.
 */
class StartCover(private val cover: View, private val minMs: Long, private val onLeave: () -> Unit) {
    private var shownAt = 0L
    private var ready = false
    private var left = false
    private val loops = ArrayList<ObjectAnimator>()
    private val leave = Runnable { hide() }

    val showing: Boolean get() = !left

    fun start() {
        cover.visibility = View.VISIBLE
        cover.doOnPreDraw { shownAt = SystemClock.uptimeMillis() }
        cover.postDelayed(leave, MAX_MS)

        // 고개를 저어요 (웹 로딩 화면과 같은 움직임)
        val icon = cover.findViewById<View>(R.id.cover_icon)
        icon.doOnLayout {
            it.pivotX = it.width / 2f
            it.pivotY = it.height * 0.71f
        }
        val shake = PropertyValuesHolder.ofKeyframe(
            View.ROTATION,
            Keyframe.ofFloat(0f, 0f), Keyframe.ofFloat(0.08f, -6f), Keyframe.ofFloat(0.16f, 6f),
            Keyframe.ofFloat(0.24f, -6f), Keyframe.ofFloat(0.32f, 6f), Keyframe.ofFloat(0.4f, 0f), Keyframe.ofFloat(1f, 0f)
        )
        loop(ObjectAnimator.ofPropertyValuesHolder(icon, shake), 1600, 40)   // 0.7초 안에 한 번 다 저어요
        intArrayOf(R.id.dot1, R.id.dot2, R.id.dot3).forEachIndexed { i, id ->
            val blink = PropertyValuesHolder.ofKeyframe(
                View.ALPHA,
                Keyframe.ofFloat(0f, 0.25f), Keyframe.ofFloat(0.3f, 1f), Keyframe.ofFloat(0.6f, 0.25f), Keyframe.ofFloat(1f, 0.25f)
            )
            loop(ObjectAnimator.ofPropertyValuesHolder(cover.findViewById<View>(id), blink), 1200, i * 200L)
        }
    }

    private fun loop(a: ObjectAnimator, ms: Long, delay: Long) {
        a.duration = ms
        a.startDelay = delay
        a.repeatCount = ValueAnimator.INFINITE
        a.start()
        loops.add(a)
    }

    /** 웹 화면이 다 그려졌어요. */
    fun pageReady() {
        if (ready || left) return
        ready = true
        val seen = if (shownAt == 0L) 0L else SystemClock.uptimeMillis() - shownAt
        cover.removeCallbacks(leave)
        cover.postDelayed(leave, (minMs - seen).coerceAtLeast(0L))
    }

    fun hide() {
        if (left) return
        left = true
        cover.removeCallbacks(leave)
        onLeave()
        cover.animate().alpha(0f).setDuration(LEAVE_MS).withEndAction {
            cover.visibility = View.GONE
            stop()
        }.start()
    }

    fun stop() {
        cover.removeCallbacks(leave)
        loops.forEach { it.cancel() }
        loops.clear()
    }

    companion object {
        /** 로딩 화면을 보여 주는 시간. 사라지는 시간까지 더해 1초예요 (웹의 SPLASH_MS, SPLASH_OUT 과 같아요). */
        const val SHOW_MS = 700L
        private const val LEAVE_MS = 300L

        /** 인터넷이 아주 느려도 여기까지만 덮어요. */
        const val MAX_MS = 20_000L
    }
}
