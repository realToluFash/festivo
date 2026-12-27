package expo.modules.requestsatonce

import android.app.Application
import android.content.Context
import com.facebook.react.modules.network.OkHttpClientProvider
import expo.modules.core.interfaces.ApplicationLifecycleListener
import expo.modules.core.interfaces.Package
import okhttp3.Dispatcher

/** OkHttp's own is 5 to a host for each client, and each open live connection holds one: a sixth never opens, and its screen hears nothing (sc-215442). */
internal const val REQUESTS_AT_ONCE = 64

internal class RaiseRequestsAtOnce : ApplicationLifecycleListener {
  override fun onCreate(application: Application) {
    OkHttpClientProvider.setOkHttpClientFactory {
      OkHttpClientProvider.createClientBuilder(application)
        .dispatcher(
          Dispatcher().apply {
            maxRequests = REQUESTS_AT_ONCE
            maxRequestsPerHost = REQUESTS_AT_ONCE
          },
        )
        .build()
    }
  }
}

// Expo's autolinking finds this class by its file name ending in Package.
class RequestsAtOncePackage : Package {
  override fun createApplicationLifecycleListeners(context: Context): List<ApplicationLifecycleListener> =
    listOf(RaiseRequestsAtOnce())
}
