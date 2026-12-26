package com.zihozium.mateunjari

import android.app.Activity
import android.content.Context
import android.os.Handler
import android.os.Looper
import com.android.billingclient.api.BillingClient
import com.android.billingclient.api.BillingClient.BillingResponseCode
import com.android.billingclient.api.BillingClientStateListener
import com.android.billingclient.api.BillingFlowParams
import com.android.billingclient.api.BillingResult
import com.android.billingclient.api.PendingPurchasesParams
import com.android.billingclient.api.ProductDetails
import com.android.billingclient.api.Purchase
import com.android.billingclient.api.PurchasesUpdatedListener
import com.android.billingclient.api.QueryProductDetailsParams
import com.android.billingclient.api.QueryPurchasesParams
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.withTimeoutOrNull
import java.security.MessageDigest

/** Play 없이 시험할 수 있는 판단들. */
object BillingRules {
    const val PRODUCT = "plus"
    const val TRIAL_OFFER = "trial"
    val PLANS = listOf("monthly", "yearly")

    data class Phase(val price: String, val micros: Long, val currency: String, val period: String)

    /** offerId 가 null 이면 기본 요금제예요. */
    data class Offer(val basePlanId: String, val offerId: String?, val token: String, val phases: List<Phase>)

    /** 가진 구독. plan 은 이 기기에서 산 것만 알 수 있어요 (Play 는 요금제를 알려 주지 않아요). */
    data class Owned(val token: String, val pending: Boolean, val plan: String?)

    sealed class Action {
        object New : Action()
        data class Change(val oldToken: String) : Action()
        object AlreadyOwned : Action()
    }

    /** Play 는 받을 수 있는 혜택만 돌려줘요. 무료 체험이 있으면 그것, 없으면 기본 요금제. */
    fun chooseOffer(offers: List<Offer>, plan: String): Offer? {
        if (plan !in PLANS) return null
        val mine = offers.filter { it.basePlanId == plan }
        return mine.firstOrNull { it.offerId == TRIAL_OFFER } ?: mine.firstOrNull { it.offerId == null }
    }

    fun plans(offers: List<Offer>): List<BillingPlan> = PLANS.mapNotNull { plan ->
        val offer = chooseOffer(offers, plan) ?: return@mapNotNull null
        // 마지막 유료 단계가 계속 반복되는 요금이에요
        val paid = offer.phases.lastOrNull { it.micros > 0 } ?: return@mapNotNull null
        val free = offer.phases.firstOrNull { it.micros == 0L }
        BillingPlan(plan, paid.price, paid.micros, paid.currency, free?.period)
    }

    fun decide(owned: Owned?, plan: String): Action = when {
        owned == null -> Action.New
        // 결제를 기다리는 구독은 바꿀 수 없어요
        owned.pending || owned.plan == plan -> Action.AlreadyOwned
        else -> Action.Change(owned.token)
    }

    /** 성공이면 null. */
    fun failCode(responseCode: Int): String? = when (responseCode) {
        BillingResponseCode.OK -> null
        BillingResponseCode.USER_CANCELED -> "cancelled"
        BillingResponseCode.ITEM_ALREADY_OWNED -> "already-owned"
        BillingResponseCode.SERVICE_DISCONNECTED,
        BillingResponseCode.SERVICE_UNAVAILABLE,
        BillingResponseCode.NETWORK_ERROR -> "network"
        BillingResponseCode.BILLING_UNAVAILABLE,
        BillingResponseCode.FEATURE_NOT_SUPPORTED -> "billing-unavailable"
        BillingResponseCode.ITEM_UNAVAILABLE -> "no-product"
        else -> "error"
    }
}

/** 구독 결제. 확인(acknowledge)은 서버가 해요. 모든 함수는 메인 스레드에서 불러요. */
class Billing(private val activity: Activity) : PurchasesUpdatedListener {
    private class Failed(val code: String) : Exception()
    private class Update(val result: BillingResult, val purchases: List<Purchase>)

    private var client: BillingClient? = null
    private var setUp = false
    private var connecting: CompletableDeferred<Int>? = null
    private var closed = false
    private var busy = false

    /** 구매 창의 답. null 은 답 없이 창이 닫혔다는 뜻이에요. */
    private var waiting: CompletableDeferred<Update?>? = null
    private val handler = Handler(Looper.getMainLooper())

    suspend fun billingInfo(id: String): String = guard(id) {
        val plans = BillingRules.plans(offers(product(connect())))
        if (plans.isEmpty()) throw Failed("no-product")
        BridgeMessage.billingInfoReply(id, plans)
    }

    suspend fun purchases(id: String): String = guard(id) {
        val list = owned(connect()).mapNotNull { p ->
            state(p)?.let { BillingPurchase(p.purchaseToken, it, p.isAutoRenewing) }
        }
        BridgeMessage.purchasesReply(id, list)
    }

    suspend fun buy(id: String, plan: String, account: String): String {
        if (busy) return BridgeMessage.failReply(id, "busy")
        busy = true
        return try {
            guard(id) { purchase(id, plan, account) }
        } finally {
            busy = false
            waiting = null
        }
    }

    private suspend fun purchase(id: String, plan: String, account: String): String {
        val c = connect()
        val details = product(c)
        val offer = BillingRules.chooseOffer(offers(details), plan) ?: throw Failed("no-product")
        val before = owned(c).firstOrNull { state(it) != null }
        val action = BillingRules.decide(
            before?.let { BillingRules.Owned(it.purchaseToken, state(it) == "pending", knownPlan(it.purchaseToken)) },
            plan
        )
        if (action == BillingRules.Action.AlreadyOwned) throw Failed("already-owned")

        val item = BillingFlowParams.ProductDetailsParams.newBuilder()
            .setProductDetails(details)
            .setOfferToken(offer.token)
        val flow = BillingFlowParams.newBuilder().setObfuscatedAccountId(account)
        if (action is BillingRules.Action.Change) {
            // 같은 상품 안에서 요금제를 바꿀 때 Play 는 WITH_TIME_PRORATION 을 받지 않아요.
            // CHARGE_FULL_PRICE 는 새 요금을 바로 받고 남은 기간을 더해 줘요
            item.setSubscriptionProductReplacementParams(
                BillingFlowParams.ProductDetailsParams.SubscriptionProductReplacementParams.newBuilder()
                    .setOldProductId(BillingRules.PRODUCT)
                    .setReplacementMode(
                        BillingFlowParams.ProductDetailsParams.SubscriptionProductReplacementParams
                            .ReplacementMode.CHARGE_FULL_PRICE
                    )
                    .build()
            )
            flow.setSubscriptionUpdateParams(
                BillingFlowParams.SubscriptionUpdateParams.newBuilder().setOldPurchaseToken(action.oldToken).build()
            )
        }
        flow.setProductDetailsParamsList(listOf(item.build()))

        if (closed || activity.isFinishing) throw Failed("error")
        val answer = CompletableDeferred<Update?>()
        waiting = answer
        check(c.launchBillingFlow(activity, flow.build()))
        // 구매 창은 사람이 쓰는 동안 시간 제한을 두지 않아요
        val update = answer.await()
        waiting = null

        if (update != null) check(update.result)
        val bought = update?.purchases?.firstOrNull { BillingRules.PRODUCT in it.products }
            ?: owned(c).firstOrNull { state(it) != null && it.purchaseToken != before?.purchaseToken }
            ?: throw Failed(if (update == null) "cancelled" else "error")
        // 요금제 바꾸기의 결제가 아직이면 예전 토큰이 그대로 살아 있어요
        if (bought.pendingPurchaseUpdate?.products?.contains(BillingRules.PRODUCT) == true) {
            return BridgeMessage.buyReply(id, bought.purchaseToken, "pending")
        }
        val state = state(bought) ?: throw Failed("error")
        remember(bought.purchaseToken, plan)
        return BridgeMessage.buyReply(id, bought.purchaseToken, state)
    }

    /** 아무도 기다리지 않을 때 오면 버려요. 웹이 열릴 때 purchases 로 다시 물어요. */
    override fun onPurchasesUpdated(result: BillingResult, purchases: MutableList<Purchase>?) {
        waiting?.complete(Update(result, purchases.orEmpty()))
    }

    /** 구매 창 위에서 앱 아이콘을 다시 누르면(singleTask) 창만 닫히고 답이 안 올 수 있어요. */
    fun onResume() {
        val w = waiting ?: return
        handler.postDelayed({ w.complete(null) }, RESUME_WAIT_MS)
    }

    fun close() {
        closed = true
        handler.removeCallbacksAndMessages(null)
        waiting?.complete(null)
        drop()
    }

    private fun drop() {
        setUp = false
        connecting?.complete(BillingResponseCode.SERVICE_DISCONNECTED)
        connecting = null
        client?.endConnection()
        client = null
    }

    private suspend fun guard(id: String, work: suspend () -> String): String = try {
        work()
    } catch (e: Failed) {
        BridgeMessage.failReply(id, e.code)
    }

    private fun check(result: BillingResult) {
        BillingRules.failCode(result.responseCode)?.let { throw Failed(it) }
    }

    private suspend fun connect(): BillingClient {
        if (closed) throw Failed("error")
        client?.let { if (setUp) return it }
        val c = client ?: BillingClient.newBuilder(activity.applicationContext)
            .setListener(this)
            .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
            .enableAutoServiceReconnection()
            .build()
            .also { client = it }
        // 연결 중에 다른 요청이 오면 같은 답을 함께 기다려요
        val pending = connecting ?: CompletableDeferred<Int>().also { d ->
            connecting = d
            c.startConnection(object : BillingClientStateListener {
                override fun onBillingSetupFinished(result: BillingResult) {
                    if (client !== c) return
                    setUp = result.responseCode == BillingResponseCode.OK
                    connecting = null
                    d.complete(result.responseCode)
                }

                override fun onBillingServiceDisconnected() {
                    if (client !== c || d.isCompleted) return
                    connecting = null
                    d.complete(BillingResponseCode.SERVICE_DISCONNECTED)
                }
            })
        }
        val code = withTimeoutOrNull(TIMEOUT_MS) { pending.await() }
        if (code == null) {
            // 답이 없는 연결은 버리고 다음에 새로 만들어요
            if (client === c) drop()
            throw Failed("network")
        }
        BillingRules.failCode(code)?.let { throw Failed(it) }
        return c
    }

    private suspend fun product(c: BillingClient): ProductDetails {
        val params = QueryProductDetailsParams.newBuilder()
            .setProductList(
                listOf(
                    QueryProductDetailsParams.Product.newBuilder()
                        .setProductId(BillingRules.PRODUCT)
                        .setProductType(BillingClient.ProductType.SUBS)
                        .build()
                )
            )
            .build()
        val answer = CompletableDeferred<Pair<BillingResult, List<ProductDetails>>>()
        c.queryProductDetailsAsync(params) { result, found -> answer.complete(result to found.productDetailsList) }
        val (result, list) = withTimeoutOrNull(TIMEOUT_MS) { answer.await() } ?: throw Failed("network")
        check(result)
        return list.firstOrNull { it.productId == BillingRules.PRODUCT } ?: throw Failed("no-product")
    }

    private fun offers(details: ProductDetails): List<BillingRules.Offer> =
        details.subscriptionOfferDetails.orEmpty().map { o ->
            BillingRules.Offer(
                o.basePlanId, o.offerId, o.offerToken,
                o.pricingPhases.pricingPhaseList.map {
                    BillingRules.Phase(it.formattedPrice, it.priceAmountMicros, it.priceCurrencyCode, it.billingPeriod)
                }
            )
        }

    /** 이 구글 계정이 가진 `plus`. */
    private suspend fun owned(c: BillingClient): List<Purchase> {
        val params = QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.SUBS).build()
        val answer = CompletableDeferred<Pair<BillingResult, List<Purchase>>>()
        c.queryPurchasesAsync(params) { result, found -> answer.complete(result to found) }
        val (result, list) = withTimeoutOrNull(TIMEOUT_MS) { answer.await() } ?: throw Failed("network")
        check(result)
        return list.filter { BillingRules.PRODUCT in it.products }
    }

    private fun state(p: Purchase): String? = when (p.purchaseState) {
        Purchase.PurchaseState.PURCHASED -> "purchased"
        Purchase.PurchaseState.PENDING -> "pending"
        else -> null
    }

    // 산 요금제를 기억해 둬요. 토큰은 해시로만 남겨요
    private fun prefs() = activity.getSharedPreferences("billing", Context.MODE_PRIVATE)

    private fun hash(token: String): String =
        MessageDigest.getInstance("SHA-256").digest(token.toByteArray()).joinToString("") { "%02x".format(it) }

    private fun remember(token: String, plan: String) {
        prefs().edit().putString("token", hash(token)).putString("plan", plan).apply()
    }

    private fun knownPlan(token: String): String? =
        if (prefs().getString("token", null) == hash(token)) prefs().getString("plan", null) else null

    private companion object {
        const val TIMEOUT_MS = 15_000L
        const val RESUME_WAIT_MS = 5_000L
    }
}
