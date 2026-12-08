package com.squadup.app

import android.os.Bundle
import android.content.Intent
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.lifecycle.lifecycleScope
import com.razorpay.Checkout
import com.razorpay.PaymentData
import com.razorpay.PaymentResultWithDataListener
import kotlinx.coroutines.launch
import org.json.JSONObject

class MainActivity : ComponentActivity(), PaymentResultWithDataListener {
    private lateinit var api: ApiClient
    private val paymentVersionState = androidx.compose.runtime.mutableIntStateOf(0)
    private val paymentMessageState = androidx.compose.runtime.mutableStateOf("")

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val store = SessionStore(applicationContext)
        api = ApiClient(BuildConfig.API_BASE_URL.trimEnd('/'), store)
        Checkout.preload(applicationContext)
        setContent {
            SquadTheme {
                SquadApp(
                    api = api,
                    paymentVersion = paymentVersionState.intValue,
                    paymentMessage = paymentMessageState.value,
                    onCheckout = ::openCheckout,
                    onShareInvites = ::shareInvites,
                )
            }
        }
    }

    private fun shareInvites(tokens: org.json.JSONArray) {
        if (tokens.length() == 0) return
        val inviteCodes = (0 until tokens.length()).joinToString("\n") { index ->
            "${index + 1}. ${tokens.optString(index)}"
        }
        val share = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(
                Intent.EXTRA_TEXT,
                "Join my SquadUp team! Sign in, open My Profile, and enter this 15-minute invite code:\n$inviteCodes",
            )
        }
        startActivity(Intent.createChooser(share, "Invite your squad"))
    }

    private fun openCheckout(order: JSONObject) {
        try {
            val options = JSONObject().apply {
                put("key", order.getString("keyId"))
                put("name", "SquadUp")
                put("description", "Secure your spot in the squad")
                put("order_id", order.getString("orderId"))
                put("currency", "INR")
                put("amount", order.getInt("amountPaise"))
                put("theme", JSONObject().put("color", "#10B981"))
                put("retry", JSONObject().put("enabled", true).put("max_count", 2))
            }
            Checkout().open(this, options)
        } catch (error: Exception) {
            paymentMessageState.value = error.message ?: "Could not open Razorpay checkout."
            paymentVersionState.intValue += 1
        }
    }

    override fun onPaymentSuccess(paymentId: String?, paymentData: PaymentData?) {
        val resolvedPaymentId = paymentData?.paymentId ?: paymentId
        val orderId = paymentData?.orderId
        val signature = paymentData?.signature
        if (resolvedPaymentId.isNullOrBlank() || orderId.isNullOrBlank() || signature.isNullOrBlank()) {
            paymentMessageState.value = "Payment confirmation was incomplete. Refresh your registration."
            paymentVersionState.intValue += 1
            return
        }
        lifecycleScope.launch {
            try {
                api.verifyPayment(resolvedPaymentId, orderId, signature)
                paymentMessageState.value = "Payment confirmed. Your spot is secured!"
            } catch (error: Exception) {
                paymentMessageState.value = error.message ?: "Payment is being verified. Refresh shortly."
            }
            paymentVersionState.intValue += 1
        }
    }

    override fun onPaymentError(errorCode: Int, response: String?, paymentData: PaymentData?) {
        paymentMessageState.value = if (errorCode == Checkout.PAYMENT_CANCELED) {
            "Checkout was closed. Your 15-minute spot hold remains active."
        } else {
            response?.takeIf(String::isNotBlank) ?: "Payment could not be completed."
        }
        paymentVersionState.intValue += 1
    }
}
