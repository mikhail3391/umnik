package ru.umnik.game

import android.app.Activity
import android.os.SystemClock
import android.webkit.JavascriptInterface
import android.webkit.WebView
import com.yandex.mobile.ads.common.AdError
import com.yandex.mobile.ads.common.AdRequestConfiguration
import com.yandex.mobile.ads.common.AdRequestError
import com.yandex.mobile.ads.common.ImpressionData
import com.yandex.mobile.ads.common.MobileAds
import com.yandex.mobile.ads.interstitial.InterstitialAd
import com.yandex.mobile.ads.interstitial.InterstitialAdEventListener
import com.yandex.mobile.ads.interstitial.InterstitialAdLoadListener
import com.yandex.mobile.ads.interstitial.InterstitialAdLoader
import com.yandex.mobile.ads.rewarded.Reward
import com.yandex.mobile.ads.rewarded.RewardedAd
import com.yandex.mobile.ads.rewarded.RewardedAdEventListener
import com.yandex.mobile.ads.rewarded.RewardedAdLoadListener
import com.yandex.mobile.ads.rewarded.RewardedAdLoader

/**
 * Мост между игрой (JS) и Yandex Mobile Ads.
 * JS: UmnikAndroid.showInterstitial(id) / UmnikAndroid.showRewarded(id)
 * Ответ в JS: window.__umnikAds._event(id, "open" | "close" | "rewarded" | "error", wasShown)
 */
class AdsBridge(private val activity: Activity, private val webView: WebView) {

    companion object {
        /** Минимальная пауза между межстраничными показами (как у Яндекс Игр — не чаще раза в 60–90 с). */
        const val INTERSTITIAL_MIN_INTERVAL_MS = 90_000L
        /** Первая межстраничная — не раньше, чем через 2 минуты после запуска. */
        const val FIRST_INTERSTITIAL_DELAY_MS = 120_000L
    }

    private val startedAt = SystemClock.elapsedRealtime()
    private var lastInterstitialAt = 0L

    private var interstitialLoader: InterstitialAdLoader? = null
    private var rewardedLoader: RewardedAdLoader? = null
    private var interstitial: InterstitialAd? = null
    private var rewarded: RewardedAd? = null
    private var loadingInterstitial = false
    private var loadingRewarded = false
    private var showing = false

    init {
        MobileAds.initialize(activity) {
            activity.runOnUiThread { loadInterstitial(); loadRewarded() }
        }
    }

    // ---------- загрузка ----------

    private fun loadInterstitial() {
        if (interstitial != null || loadingInterstitial) return
        loadingInterstitial = true
        val loader = interstitialLoader ?: InterstitialAdLoader(activity).also { l ->
            l.setAdLoadListener(object : InterstitialAdLoadListener {
                override fun onAdLoaded(ad: InterstitialAd) { interstitial = ad; loadingInterstitial = false }
                override fun onAdFailedToLoad(error: AdRequestError) { loadingInterstitial = false; retry { loadInterstitial() } }
            })
            interstitialLoader = l
        }
        loader.loadAd(AdRequestConfiguration.Builder(BuildConfig.INTERSTITIAL_ID).build())
    }

    private fun loadRewarded() {
        if (rewarded != null || loadingRewarded) return
        loadingRewarded = true
        val loader = rewardedLoader ?: RewardedAdLoader(activity).also { l ->
            l.setAdLoadListener(object : RewardedAdLoadListener {
                override fun onAdLoaded(ad: RewardedAd) { rewarded = ad; loadingRewarded = false }
                override fun onAdFailedToLoad(error: AdRequestError) { loadingRewarded = false; retry { loadRewarded() } }
            })
            rewardedLoader = l
        }
        loader.loadAd(AdRequestConfiguration.Builder(BuildConfig.REWARDED_ID).build())
    }

    private fun retry(block: () -> Unit) {
        webView.postDelayed({ if (!activity.isFinishing) block() }, 30_000L)
    }

    // ---------- показ (вызывается из JS) ----------

    @JavascriptInterface
    fun showInterstitial(id: String) = activity.runOnUiThread {
        val now = SystemClock.elapsedRealtime()
        val ad = interstitial
        val tooEarly = now - startedAt < FIRST_INTERSTITIAL_DELAY_MS ||
            (lastInterstitialAt != 0L && now - lastInterstitialAt < INTERSTITIAL_MIN_INTERVAL_MS)
        if (showing || ad == null || tooEarly) {
            emit(id, "close", false)
            if (ad == null) loadInterstitial()
            return@runOnUiThread
        }
        showing = true
        ad.setAdEventListener(object : InterstitialAdEventListener {
            override fun onAdShown() { emit(id, "open", true) }
            override fun onAdFailedToShow(adError: AdError) { finishInterstitial(ad); emit(id, "close", false) }
            override fun onAdDismissed() {
                lastInterstitialAt = SystemClock.elapsedRealtime()
                finishInterstitial(ad); emit(id, "close", true)
            }
            override fun onAdClicked() {}
            override fun onAdImpression(impressionData: ImpressionData?) {}
        })
        ad.show(activity)
    }

    private fun finishInterstitial(ad: InterstitialAd) {
        ad.setAdEventListener(null)
        interstitial = null
        showing = false
        loadInterstitial()
    }

    @JavascriptInterface
    fun showRewarded(id: String) = activity.runOnUiThread {
        val ad = rewarded
        if (showing || ad == null) {
            emit(id, "error", false)
            if (ad == null) loadRewarded()
            return@runOnUiThread
        }
        showing = true
        ad.setAdEventListener(object : RewardedAdEventListener {
            override fun onAdShown() { emit(id, "open", true) }
            override fun onAdFailedToShow(adError: AdError) { finishRewarded(ad); emit(id, "error", false) }
            override fun onAdDismissed() {
                // Межстраничная не должна идти сразу после ролика за награду.
                lastInterstitialAt = SystemClock.elapsedRealtime()
                finishRewarded(ad); emit(id, "close", true)
            }
            override fun onRewarded(reward: Reward) { emit(id, "rewarded", true) }
            override fun onAdClicked() {}
            override fun onAdImpression(impressionData: ImpressionData?) {}
        })
        ad.show(activity)
    }

    private fun finishRewarded(ad: RewardedAd) {
        ad.setAdEventListener(null)
        rewarded = null
        showing = false
        loadRewarded()
    }

    @JavascriptInterface
    fun isRewardedReady(): Boolean = rewarded != null

    private fun emit(id: String, event: String, shown: Boolean) {
        val safeId = id.replace(Regex("[^A-Za-z0-9_-]"), "")
        webView.post {
            webView.evaluateJavascript(
                "window.__umnikAds && window.__umnikAds._event('$safeId','$event',$shown)", null)
        }
    }

    fun destroy() {
        interstitialLoader?.setAdLoadListener(null)
        rewardedLoader?.setAdLoadListener(null)
        interstitial?.setAdEventListener(null)
        rewarded?.setAdEventListener(null)
    }
}
