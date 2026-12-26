package com.zihozium.mateunjari

import com.android.billingclient.api.BillingClient.BillingResponseCode
import com.zihozium.mateunjari.BillingRules.Action
import com.zihozium.mateunjari.BillingRules.Offer
import com.zihozium.mateunjari.BillingRules.Owned
import com.zihozium.mateunjari.BillingRules.Phase
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class BillingTest {
    private val free = Phase("무료", 0, "KRW", "P1M")
    private val month = Phase("₩3,900", 3_900_000_000, "KRW", "P1M")
    private val year = Phase("₩35,000", 35_000_000_000, "KRW", "P1Y")
    private val offers = listOf(
        Offer("yearly", null, "y", listOf(year)),
        Offer("monthly", null, "m", listOf(month)),
        Offer("monthly", "other", "mo", listOf(free, month)),
        Offer("monthly", "trial", "mt", listOf(free, month))
    )

    @Test fun choosesTrialThenBasePlan() {
        assertEquals("mt", BillingRules.chooseOffer(offers, "monthly")?.token)
        assertEquals("y", BillingRules.chooseOffer(offers, "yearly")?.token)
        assertNull(BillingRules.chooseOffer(offers, "weekly"))
        assertNull(BillingRules.chooseOffer(listOf(Offer("monthly", "other", "o", listOf(month))), "monthly"))
    }

    @Test fun readsPlansInOrder() {
        assertEquals(
            listOf(
                BillingPlan("monthly", "₩3,900", 3_900_000_000, "KRW", "P1M"),
                BillingPlan("yearly", "₩35,000", 35_000_000_000, "KRW", null)
            ),
            BillingRules.plans(offers)
        )
        assertTrue(BillingRules.plans(emptyList()).isEmpty())
    }

    @Test fun decidesWhatBuyDoes() {
        assertEquals(Action.New, BillingRules.decide(null, "monthly"))
        assertEquals(Action.AlreadyOwned, BillingRules.decide(Owned("t", false, "monthly"), "monthly"))
        assertEquals(Action.Change("t"), BillingRules.decide(Owned("t", false, "monthly"), "yearly"))
        // 다른 기기에서 샀으면 요금제를 몰라서 Play 에 맡겨요
        assertEquals(Action.Change("t"), BillingRules.decide(Owned("t", false, null), "monthly"))
        assertEquals(Action.AlreadyOwned, BillingRules.decide(Owned("t", true, null), "yearly"))
    }

    @Test fun mapsResponseCodes() {
        assertNull(BillingRules.failCode(BillingResponseCode.OK))
        assertEquals("cancelled", BillingRules.failCode(BillingResponseCode.USER_CANCELED))
        assertEquals("already-owned", BillingRules.failCode(BillingResponseCode.ITEM_ALREADY_OWNED))
        assertEquals("network", BillingRules.failCode(BillingResponseCode.SERVICE_UNAVAILABLE))
        assertEquals("network", BillingRules.failCode(BillingResponseCode.SERVICE_DISCONNECTED))
        assertEquals("network", BillingRules.failCode(BillingResponseCode.NETWORK_ERROR))
        assertEquals("billing-unavailable", BillingRules.failCode(BillingResponseCode.BILLING_UNAVAILABLE))
        assertEquals("billing-unavailable", BillingRules.failCode(BillingResponseCode.FEATURE_NOT_SUPPORTED))
        assertEquals("no-product", BillingRules.failCode(BillingResponseCode.ITEM_UNAVAILABLE))
        assertEquals("error", BillingRules.failCode(BillingResponseCode.DEVELOPER_ERROR))
        assertEquals("error", BillingRules.failCode(BillingResponseCode.ERROR))
    }

    @Test fun parsesBillingOps() {
        fun ok(raw: String) = (BridgeMessage.parse(raw) as ParseResult.Ok).request
        val account = "0123456789abcdef".repeat(4)
        assertEquals(BridgeRequest.BillingInfo("n1"), ok("""{"id":"n1","op":"billingInfo"}"""))
        assertEquals(BridgeRequest.Purchases("n2"), ok("""{"id":"n2","op":"purchases"}"""))
        assertEquals(BridgeRequest.Buy("n3", "yearly", account), ok("""{"id":"n3","op":"buy","plan":"yearly","account":"$account"}"""))
        for (bad in listOf(
            """"account":"$account"""",
            """"plan":"weekly","account":"$account"""",
            """"plan":"monthly"""",
            """"plan":"monthly","account":5""",
            """"plan":"monthly","account":"${account.uppercase()}"""",
            """"plan":"monthly","account":"${account.dropLast(1)}""""
        )) assertEquals(ParseResult.Invalid("n3"), BridgeMessage.parse("""{"id":"n3","op":"buy",$bad}"""))
    }

    @Test fun billingReplies() {
        val info = JSONObject(BridgeMessage.billingInfoReply("n1", BillingRules.plans(offers))).getJSONArray("plans")
        assertEquals("monthly", info.getJSONObject(0).getString("plan"))
        assertEquals(3_900_000_000, info.getJSONObject(0).getLong("micros"))
        assertEquals("P1M", info.getJSONObject(0).getString("trial"))
        assertTrue(info.getJSONObject(1).has("trial") && info.getJSONObject(1).isNull("trial"))
        val buy = JSONObject(BridgeMessage.buyReply("n2", "tok", "pending"))
        assertEquals("tok", buy.getString("token")); assertEquals("pending", buy.getString("state"))
        val list = JSONObject(BridgeMessage.purchasesReply("n3", listOf(BillingPurchase("tok", "purchased", true))))
        assertTrue(list.getJSONArray("purchases").getJSONObject(0).getBoolean("renews"))
        assertEquals(0, JSONObject(BridgeMessage.purchasesReply("n3", emptyList())).getJSONArray("purchases").length())
    }
}
