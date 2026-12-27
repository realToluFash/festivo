package expo.modules.requestsatonce

import android.app.Application
import android.content.Context
import com.facebook.react.modules.network.CustomClientBuilder
import com.facebook.react.modules.network.NetworkingModule
import expo.modules.core.interfaces.ApplicationLifecycleListener
import expo.modules.core.interfaces.Package
import okhttp3.OkHttpClient

/** OkHttp's own is 5 to a host for each client, and each open live connection holds one: a sixth never opens, and its screen hears nothing (sc-215442). */
internal const val REQUESTS_AT_ONCE = 64

/** Raises it on the client's own dispatcher: React Native cancels a request by looking it up there, so a new one would leave closed connections open. */
internal val moreAtOnce = CustomClientBuilder { builder: OkHttpClient.Builder ->
  builder.build().dispatcher.apply {
    maxRequests = REQUESTS_AT_ONCE
    maxRequestsPerHost = REQUESTS_AT_ONCE
  }
}

internal class RaiseRequestsAtOnce : ApplicationLifecycleListener {
  override fun onCreate(application: Application) {
    // XMLHttpRequest's client alone, which holds the live connections: fetch has its own, and its page loads stay at 5 (sc-215442).
    NetworkingModule.setCustomClientBuilder(moreAtOnce)
  }
}

// Expo's autolinking finds this class by its file name ending in Package.
class RequestsAtOncePackage : Package {
  override fun createApplicationLifecycleListeners(context: Context): List<ApplicationLifecycleListener> =
    listOf(RaiseRequestsAtOnce())
}
