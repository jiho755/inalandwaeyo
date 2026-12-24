package com.zihozium.mateunjari

import android.content.Context
import android.graphics.Typeface
import android.graphics.fonts.Font
import android.graphics.text.TextRunShaper
import android.net.Uri
import android.os.Build
import android.os.Process
import android.text.TextPaint
import android.webkit.WebResourceResponse
import android.widget.TextView
import androidx.annotation.RequiresApi
import java.io.ByteArrayInputStream
import java.io.File

/**
 * 폰 설정에서 고른 글씨체를 웹 화면에 넘겨 줘요. 갤럭시에서 고른 글씨체는 웹뷰까지 전해지지 않아서,
 * 앱이 글자를 그릴 때 실제로 쓰는 글꼴 파일을 찾아 /__phone-font/regular, /__phone-font/bold 로 내줘요.
 * 따로 고른 글씨체가 없으면 404로 답하고, 웹은 폰 기본 글씨체를 써요 (웹 쪽은 font.js).
 */
class PhoneFont(context: Context) {
    // 글자 칸이 실제로 쓰는 붓. 화면 부품은 메인 스레드에서 만들어 둬요
    private val paints = listOf(
        TextPaint(TextView(context).paint),
        TextPaint(),
        TextPaint().apply { typeface = Typeface.DEFAULT }
    )

    private val found: Map<String, ByteArray> by lazy {
        try {
            fromText() ?: fromSamsungFolder() ?: emptyMap()
        } catch (e: Throwable) {
            emptyMap()   // 글꼴을 못 찾아도 앱은 그대로 열려요
        }
    }

    /** 글꼴 요청이면 답을, 아니면 null 을 돌려줘요. */
    fun answer(url: Uri): WebResourceResponse? {
        if (url.scheme != "https" || url.host != UrlPolicy.HOST || url.path?.startsWith(PATH) != true) return null
        val bytes = found[url.path?.removePrefix(PATH)]
        return WebResourceResponse(
            "font/ttf", null, if (bytes != null) 200 else 404, if (bytes != null) "OK" else "Not Found",
            mapOf("Cache-Control" to "no-store"), ByteArrayInputStream(bytes ?: ByteArray(0))
        )
    }

    /** 글자를 실제로 놓아 보고 어떤 글꼴 파일이 쓰였는지 봐요 (안드로이드 12부터). */
    private fun fromText(): Map<String, ByteArray>? {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return null
        for (paint in paints) {
            val regular = chosen(paint) ?: continue
            val bytes = webFont(read(regular)) ?: continue
            val bold = chosen(TextPaint(paint).apply { typeface = Typeface.create(paint.typeface, Typeface.BOLD) })
            return pack(bytes, bold?.let { webFont(read(it)) })
        }
        return null
    }

    /** 이 붓이 한글(없으면 영문)에 쓰는 글꼴. 폰에 원래 있는 글꼴이면 웹뷰도 알아서 쓰니 null 이에요. */
    @RequiresApi(Build.VERSION_CODES.S)
    private fun chosen(paint: TextPaint): Font? {
        for (sample in arrayOf("가", "a")) {
            val glyphs = TextRunShaper.shapeTextRun(sample, 0, 1, 0, 1, 0f, 0f, false, paint)
            if (glyphs.glyphCount() == 0) continue
            val font = glyphs.getFont(0)
            if (!builtIn(font.file?.path)) return font
        }
        return null
    }

    @RequiresApi(Build.VERSION_CODES.S)
    private fun read(font: Font): ByteArray {
        val b = font.buffer.duplicate()
        b.rewind()
        return ByteArray(b.remaining()).also { b.get(it) }
    }

    /** 삼성 폰은 고른 글씨체를 /data/app_fonts/<사용자>/<이름>/ 에 두고, sans.loc 에 어느 것인지 적어 둬요. */
    private fun fromSamsungFolder(): Map<String, ByteArray>? {
        val base = "/data/app_fonts/${Process.myUid() / 100_000}"
        val dir = File(locPath(File(base, "sans.loc").readText(), base) ?: return null)
        val regular = if (dir.isFile) dir else File(dir, "DroidSans.ttf")
        val bold = File(dir, "DroidSans-Bold.ttf")
        val bytes = webFont(regular.readBytes()) ?: return null
        return pack(bytes, if (bold.isFile) webFont(bold.readBytes()) else null)
    }

    private fun pack(regular: ByteArray, bold: ByteArray?): Map<String, ByteArray> =
        if (bold == null || bold.contentEquals(regular)) mapOf("regular" to regular)
        else mapOf("regular" to regular, "bold" to bold)

    companion object {
        const val PATH = "/__phone-font/"
        private const val MAX_BYTES = 40_000_000
        private val systemPlaces = listOf("/system/", "/system_ext/", "/product/", "/vendor/", "/apex/", "/data/fonts/")

        internal fun builtIn(path: String?): Boolean = path != null && systemPlaces.any { path.startsWith(it) }

        /** sans.loc 는 "글꼴 자리#보이는 이름" 이에요. 기본 글씨체면 "default#default". */
        internal fun locPath(text: String, base: String): String? {
            val at = text.lineSequence().firstOrNull()?.substringBefore('#')?.trim().orEmpty()
            if (at.isEmpty() || at.endsWith("default") || at.contains("..")) return null
            val full = if (at.startsWith("/")) at else "$base/$at"
            return full.takeIf { it.startsWith("$base/") }
        }

        /** 웹에서 쓸 수 있는 글꼴 파일(ttf, otf 한 벌)만 돌려줘요. 여러 벌을 묶은 ttc 는 웹이 못 읽어요. */
        internal fun webFont(b: ByteArray): ByteArray? {
            if (b.size < 12 || b.size > MAX_BYTES) return null
            val head = String(b, 0, 4, Charsets.ISO_8859_1)
            return b.takeIf { head == "\u0000\u0001\u0000\u0000" || head == "OTTO" || head == "true" }
        }
    }
}
