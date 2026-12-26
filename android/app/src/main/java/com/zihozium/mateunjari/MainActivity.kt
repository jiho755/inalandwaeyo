package com.zihozium.mateunjari

import android.Manifest
import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.Base64
import android.view.View
import android.view.ViewGroup
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.view.WindowCompat
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.lifecycle.lifecycleScope
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebMessageCompat
import androidx.webkit.WebSettingsCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import kotlin.coroutines.cancellation.CancellationException

class MainActivity : AppCompatActivity() {
    private var webView: WebView? = null
    private lateinit var offline: View
    private lateinit var root: View
    private lateinit var cover: StartCover
    private var darkPage = false
    private var pageLoaded = false
    private var mainFrameFailed = false
    private var rendererGone = false
    private var startUrl = UrlPolicy.START_URL
    private val billing by lazy { Billing(this) }

    /** 알림 허용 창의 답을 기다리는 요청 */
    private var permissionWaiting: Pair<String, JavaScriptReplyProxy>? = null
    private val askNotifications = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        permissionWaiting?.let { (id, reply) -> reply.postMessage(BridgeMessage.grantedReply(id, granted)) }
        permissionWaiting = null
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        // 시작 화면은 움직임 없이 바로 걷어요. 바로 뒤에 똑같이 생긴 로딩 화면이 있어서 이어져 보여요.
        // 걷을 때 막대 색과 화면 채우기가 기본값으로 돌아가서 다시 정해요
        installSplashScreen().setOnExitAnimationListener {
            it.remove()
            WindowCompat.setDecorFitsSystemWindows(window, false)
            paintBars()
        }
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.auto(Color.TRANSPARENT, Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.auto(Color.TRANSPARENT, Color.TRANSPARENT)
        )
        // 버튼 세 개짜리 내비게이션 막대 뒤에 안드로이드가 까는 흰 막을 꺼서, 막대 자리도 화면과 같은 색으로 보여요
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) window.isNavigationBarContrastEnforced = false
        setContentView(R.layout.activity_main)
        Push.createChannel(this)
        // 새로 열 때만 알림의 탭을 따라요. 화면을 되살리거나 최근 앱에서 다시 열 때는 따르지 않아요.
        if (savedInstanceState == null && intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY == 0) {
            startUrl = UrlPolicy.startUrl(
                intent.getStringExtra(Push.EXTRA_TAB), intent.getStringExtra(Push.EXTRA_POLL),
                intent.getStringExtra(Push.EXTRA_TEAM), intent.getStringExtra(Push.EXTRA_ACT)
            )
        }

        root = findViewById(R.id.root)
        darkPage = systemDark()
        // 화면을 되살릴 때(다크 모드 전환 등)는 웹이 그려질 때까지만 덮어요
        cover = StartCover(findViewById(R.id.cover), if (savedInstanceState == null) StartCover.SHOW_MS else 0L) { paintBars() }
        cover.start()
        paintBars()
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or
                    WindowInsetsCompat.Type.displayCutout() or
                    WindowInsetsCompat.Type.ime()
            )
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }

        offline = findViewById(R.id.offline)
        findViewById<Button>(R.id.retry).setOnClickListener {
            offline.visibility = View.GONE
            mainFrameFailed = false
            webView?.loadUrl(startUrl)
        }

        val web = findViewById<WebView>(R.id.web)
        webView = web
        setUpWebView(web)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                val w = webView
                if (w == null || !pageLoaded || cover.showing || offline.visibility == View.VISIBLE) {
                    leaveApp(this)
                    return
                }
                w.evaluateJavascript(
                    "(function(){try{return window.__appBack?window.__appBack()===true:false}catch(e){return false}})()"
                ) { result ->
                    if (result != "true") leaveApp(this)
                }
            }
        })

        val restored = savedInstanceState?.let { s ->
            s.getBundle(STATE_WEB)?.let { web.restoreState(it) }
        }
        if (restored == null) web.loadUrl(startUrl)

        Push.onNewToken = {
            runOnUiThread { runPageScript("window.__pushToken&&window.__pushToken()") }
        }
    }

    /** 앱이 켜져 있을 때 알림을 누르면 여기로 와요. */
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        val tab = UrlPolicy.noticeTab(intent.getStringExtra(Push.EXTRA_TAB)) ?: return
        val poll = UrlPolicy.noticePoll(intent.getStringExtra(Push.EXTRA_POLL))
        val team = UrlPolicy.noticeTeam(intent.getStringExtra(Push.EXTRA_TEAM))
        val act = UrlPolicy.noticeAct(intent.getStringExtra(Push.EXTRA_ACT))
        val w = webView ?: return
        if (pageLoaded && UrlPolicy.isAppPage(w.url)) {
            w.evaluateJavascript("(function(){return window.__openTab?window.__openTab('$tab','${poll.orEmpty()}','${team.orEmpty()}','${act.orEmpty()}')===true:false})()") { result ->
                if (result != "true") webView?.loadUrl(UrlPolicy.startUrl(tab, poll, team, act))
            }
        } else {
            startUrl = UrlPolicy.startUrl(tab, poll, team, act)
            w.loadUrl(startUrl)
        }
    }

    private fun runPageScript(script: String) {
        val w = webView ?: return
        if (pageLoaded && UrlPolicy.isAppPage(w.url)) w.evaluateJavascript(script, null)
    }

    private fun handlePushPermission(id: String, reply: JavaScriptReplyProxy) {
        // Firebase 설정 없이 만든 앱은 알림이 오지 않으니 묻지 않아요
        if (!Push.configured(this)) {
            reply.postMessage(BridgeMessage.failReply(id, "unavailable"))
            return
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
        ) {
            reply.postMessage(BridgeMessage.grantedReply(id, true))
            return
        }
        if (permissionWaiting != null) {
            reply.postMessage(BridgeMessage.failReply(id, "busy"))
            return
        }
        permissionWaiting = id to reply
        askNotifications.launch(Manifest.permission.POST_NOTIFICATIONS)
    }

    /** 뒤로 가기를 웹이 쓰지 않으면, 이 기기의 기본 동작(홈으로 보내기/닫기)을 따라요. */
    private fun leaveApp(cb: OnBackPressedCallback) {
        cb.isEnabled = false
        onBackPressedDispatcher.onBackPressed()
        cb.isEnabled = true
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun setUpWebView(web: WebView) {
        val debuggable = (applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0
        WebView.setWebContentsDebuggingEnabled(debuggable)
        web.setBackgroundColor(Color.TRANSPARENT)
        // 기본 스크롤 막대는 끄고, 웹 화면이 직접 그리는 막대(팝업과 같은 모양)만 보여요
        web.isVerticalScrollBarEnabled = false
        web.isHorizontalScrollBarEnabled = false

        val s = web.settings
        s.javaScriptEnabled = true
        s.domStorageEnabled = true
        s.allowFileAccess = false
        s.allowContentAccess = false
        s.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        s.setSupportMultipleWindows(false)
        s.javaScriptCanOpenWindowsAutomatically = false
        s.userAgentString = s.userAgentString + " MateunjariApp/" + versionName()
        if (WebViewFeature.isFeatureSupported(WebViewFeature.SAFE_BROWSING_ENABLE)) {
            WebSettingsCompat.setSafeBrowsingEnabled(s, true)
        }
        // 페이지가 스스로 다크 모드를 지원해요. 웹뷰가 색을 멋대로 뒤집지 않게 꺼요.
        if (WebViewFeature.isFeatureSupported(WebViewFeature.ALGORITHMIC_DARKENING)) {
            WebSettingsCompat.setAlgorithmicDarkeningAllowed(s, false)
        }

        val phoneFont = PhoneFont(this)
        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                phoneFont.answer(request.url)

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
                handleNavigation(request.url)

            override fun onPageStarted(view: WebView, url: String?, favicon: android.graphics.Bitmap?) {
                mainFrameFailed = false
            }

            override fun onPageFinished(view: WebView, url: String?) {
                if (!mainFrameFailed) {
                    pageLoaded = true
                    offline.visibility = View.GONE
                    // 지금 내용이 화면에 그려진 다음에 걷어요. 답이 늦어도 0.6초 뒤에는 걷어요
                    if (cover.showing) {
                        view.postVisualStateCallback(0, object : WebView.VisualStateCallback() {
                            override fun onComplete(requestId: Long) = cover.pageReady()
                        })
                        view.postDelayed({ cover.pageReady() }, 600)
                    }
                }
            }

            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                if (request.isForMainFrame) showOfflineIfFirstLoad()
            }

            override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, errorResponse: WebResourceResponse) {
                if (request.isForMainFrame && errorResponse.statusCode >= 400) showOfflineIfFirstLoad()
            }

            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                rendererGone = true
                (view.parent as? ViewGroup)?.removeView(view)
                view.destroy()
                webView = null
                recreate()
                return true
            }
        }

        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(
                web, "MateunjariNative", setOf(UrlPolicy.ORIGIN),
                WebViewCompat.WebMessageListener { view, message, sourceOrigin, isMainFrame, replyProxy ->
                    onBridgeMessage(view, message, sourceOrigin, isMainFrame, replyProxy)
                }
            )
        }
    }

    /** 처음 불러오기에 실패했을 때만 안내 화면을 보여요. 이미 열린 화면은 그대로 둬요. */
    private fun showOfflineIfFirstLoad() {
        mainFrameFailed = true
        if (!pageLoaded) {
            offline.visibility = View.VISIBLE
            cover.hide()
        }
    }

    private fun handleNavigation(uri: Uri): Boolean {
        return when (UrlPolicy.decide(uri.toString())) {
            UrlPolicy.Decision.STAY -> false
            UrlPolicy.Decision.EXTERNAL -> {
                try {
                    startActivity(Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE))
                } catch (e: ActivityNotFoundException) {
                    // 열 앱이 없으면 아무 일도 하지 않아요.
                }
                true
            }
            UrlPolicy.Decision.IGNORE -> true
        }
    }

    private fun onBridgeMessage(
        view: WebView,
        message: WebMessageCompat,
        sourceOrigin: Uri,
        isMainFrame: Boolean,
        reply: JavaScriptReplyProxy
    ) {
        // 같은 주소(github.io)를 쓰는 다른 저장소 페이지가 보낸 요청은 받지 않아요.
        if (!isMainFrame || !UrlPolicy.isAppOrigin(sourceOrigin.toString().trimEnd('/')) ||
            !UrlPolicy.isAppPage(view.url)
        ) return
        when (val parsed = BridgeMessage.parse(message.data)) {
            is ParseResult.Invalid -> parsed.id?.let { reply.postMessage(BridgeMessage.failReply(it, "bad-request")) }
            is ParseResult.Ok -> when (val r = parsed.request) {
                is BridgeRequest.SignIn -> lifecycleScope.launch {
                    val out = when (val res = GoogleSignIn.signIn(this@MainActivity, r.webClientId)) {
                        is GoogleSignIn.Result.Token -> BridgeMessage.okReply(r.id, res.idToken)
                        is GoogleSignIn.Result.Failure -> BridgeMessage.failReply(r.id, res.code)
                    }
                    reply.postMessage(out)
                }
                is BridgeRequest.SignOut -> lifecycleScope.launch {
                    GoogleSignIn.signOut(this@MainActivity)
                    reply.postMessage(BridgeMessage.okReply(r.id))
                }
                is BridgeRequest.Copy -> reply.postMessage(
                    if (copyText(r.text)) BridgeMessage.okReply(r.id) else BridgeMessage.failReply(r.id, "error")
                )
                is BridgeRequest.Share -> reply.postMessage(
                    if (shareText(r.text)) BridgeMessage.okReply(r.id) else BridgeMessage.failReply(r.id, "error")
                )
                is BridgeRequest.ShareImage -> lifecycleScope.launch {
                    val ok = shareImage(r.name, r.data)
                    reply.postMessage(if (ok) BridgeMessage.okReply(r.id) else BridgeMessage.failReply(r.id, "error"))
                }
                is BridgeRequest.Biometric -> handleBiometric(r, reply)
                is BridgeRequest.Theme -> {
                    applyTheme(r)
                    reply.postMessage(BridgeMessage.okReply(r.id))
                }
                is BridgeRequest.PushToken -> Push.token(this) { token, reason ->
                    reply.postMessage(BridgeMessage.tokenReply(r.id, token, reason))
                }
                is BridgeRequest.PushPermission -> handlePushPermission(r.id, reply)
                is BridgeRequest.NotifySettings -> {
                    Push.createChannel(this)
                    val ok = Push.openSettings(this)
                    reply.postMessage(if (ok) BridgeMessage.okReply(r.id) else BridgeMessage.failReply(r.id, "unavailable"))
                }
                is BridgeRequest.BillingInfo -> answerBilling(r.id, reply) { billing.billingInfo(r.id) }
                is BridgeRequest.Buy -> answerBilling(r.id, reply) { billing.buy(r.id, r.plan, r.account) }
                is BridgeRequest.Purchases -> answerBilling(r.id, reply) { billing.purchases(r.id) }
            }
        }
    }

    /** 오류가 나거나 화면이 닫혀도 답은 꼭 한 번 보내요. */
    private fun answerBilling(id: String, reply: JavaScriptReplyProxy, work: suspend () -> String) {
        lifecycleScope.launch(start = CoroutineStart.UNDISPATCHED) {
            var out = BridgeMessage.failReply(id, "error")
            try {
                out = work()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                // 아래에서 error 로 답해요
            } finally {
                // 웹뷰가 이미 없어졌으면 보낼 곳이 없어요
                runCatching { reply.postMessage(out) }
            }
        }
    }

    override fun onResume() {
        super.onResume()
        billing.onResume()
    }

    private fun biometricAuthenticators(): Int =
        BiometricManager.Authenticators.BIOMETRIC_STRONG or BiometricManager.Authenticators.BIOMETRIC_WEAK

    private fun biometricAvailable(): Boolean = try {
        BiometricManager.from(this).canAuthenticate(biometricAuthenticators()) == BiometricManager.BIOMETRIC_SUCCESS
    } catch (e: Exception) {
        false
    }

    private fun handleBiometric(r: BridgeRequest.Biometric, reply: JavaScriptReplyProxy) {
        if (r.action == "available") {
            reply.postMessage(BridgeMessage.okReply(r.id, available = biometricAvailable()))
            return
        }
        if (!biometricAvailable()) {
            reply.postMessage(BridgeMessage.failReply(r.id, "unavailable"))
            return
        }
        cover.hide()   // 앱 잠금이 켜져 있으면 로딩 화면 위가 아니라 잠금 화면 위에서 물어봐요
        try {
            val executor = ContextCompat.getMainExecutor(this)
            val prompt = BiometricPrompt(this, executor, object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                    reply.postMessage(BridgeMessage.okReply(r.id))
                }

                override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                    val code = when (errorCode) {
                        BiometricPrompt.ERROR_USER_CANCELED,
                        BiometricPrompt.ERROR_NEGATIVE_BUTTON,
                        BiometricPrompt.ERROR_CANCELED -> "cancelled"
                        BiometricPrompt.ERROR_LOCKOUT,
                        BiometricPrompt.ERROR_LOCKOUT_PERMANENT -> "lockout"
                        else -> "error"
                    }
                    reply.postMessage(BridgeMessage.failReply(r.id, code))
                }
            })
            val info = BiometricPrompt.PromptInfo.Builder()
                .setTitle(r.title.ifEmpty { getString(R.string.app_name) })
                .setNegativeButtonText(r.cancel.ifEmpty { getString(R.string.biometric_cancel) })
                .setAllowedAuthenticators(biometricAuthenticators())
                .build()
            prompt.authenticate(info)
        } catch (e: Exception) {
            reply.postMessage(BridgeMessage.failReply(r.id, "error"))
        }
    }

    private fun systemDark(): Boolean =
        (resources.configuration.uiMode and android.content.res.Configuration.UI_MODE_NIGHT_MASK) ==
            android.content.res.Configuration.UI_MODE_NIGHT_YES

    /** 웹의 화면 모드와 테마 색상에 맞춰 상태 표시줄·내비게이션 막대 자리의 바탕색과 아이콘 색을 정해요. */
    private fun applyTheme(r: BridgeRequest.Theme) {
        darkPage = when (r.mode) {
            "dark" -> true
            "light" -> false
            else -> systemDark()
        }
        runOnUiThread {
            r.bg?.let { root.setBackgroundColor(Color.parseColor(it)) }
            paintBars()
        }
    }

    private fun paintBars() {
        val dark = darkPage && !cover.showing   // 로딩 화면은 늘 밝은 하늘색이에요
        val c = WindowCompat.getInsetsController(window, window.decorView)
        c.isAppearanceLightStatusBars = !dark
        c.isAppearanceLightNavigationBars = !dark
    }

    private fun copyText(text: String): Boolean = try {
        val cm = getSystemService(CLIPBOARD_SERVICE) as ClipboardManager
        cm.setPrimaryClip(ClipData.newPlainText(getString(R.string.app_name), text))
        true
    } catch (e: Exception) {
        false
    }

    private fun shareText(text: String): Boolean = try {
        val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text)
        startActivity(Intent.createChooser(send, getString(R.string.share_title)))
        true
    } catch (e: Exception) {
        false
    }

    /** 이미지를 캐시의 shared/ 에 하나만 두고 공유 창을 열어요. */
    private suspend fun shareImage(name: String, data: String): Boolean = try {
        val file = withContext(Dispatchers.IO) {
            val dir = File(cacheDir, "shared")
            dir.mkdirs()
            dir.listFiles()?.forEach { it.delete() }
            File(dir, BridgeMessage.safeFileName(name)).apply { writeBytes(Base64.decode(data, Base64.DEFAULT)) }
        }
        val uri = FileProvider.getUriForFile(this, "$packageName.files", file)
        val send = Intent(Intent.ACTION_SEND)
            .setType("image/png")
            .putExtra(Intent.EXTRA_STREAM, uri)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        // 공유 창의 미리보기도 읽을 수 있게 ClipData 에도 담아요
        send.clipData = ClipData.newRawUri(file.name, uri)
        startActivity(Intent.createChooser(send, getString(R.string.share_title)))
        true
    } catch (e: Exception) {
        false
    }

    private fun versionName(): String = try {
        packageManager.getPackageInfo(packageName, 0).versionName ?: "0"
    } catch (e: Exception) {
        "0"
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        val w = webView
        if (w != null && !rendererGone) {
            val b = Bundle()
            w.saveState(b)
            outState.putBundle(STATE_WEB, b)
        }
    }

    override fun onDestroy() {
        Push.onNewToken = null
        billing.close()
        cover.stop()
        webView?.let {
            (it.parent as? ViewGroup)?.removeView(it)
            it.destroy()
        }
        webView = null
        super.onDestroy()
    }

    companion object {
        private const val STATE_WEB = "web"
    }
}
