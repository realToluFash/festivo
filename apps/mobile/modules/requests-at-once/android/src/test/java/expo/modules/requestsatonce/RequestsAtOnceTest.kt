package expo.modules.requestsatonce

import android.app.Application
import com.facebook.react.modules.network.OkHttpClientProvider
import okhttp3.Call
import okhttp3.Callback
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import okhttp3.mockwebserver.SocketPolicy
import org.junit.After
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.io.IOException
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

private const val LIVE_CONNECTIONS = 20

class RequestsAtOnceTest {
  @get:Rule
  val cache = TemporaryFolder()

  private val lives = CountDownLatch(LIVE_CONNECTIONS)
  private val server = MockWebServer()
  private lateinit var client: OkHttpClient

  @Before
  fun open() {
    server.dispatcher = object : Dispatcher() {
      override fun dispatch(request: RecordedRequest): MockResponse {
        if (request.path != "/live") return MockResponse()
        lives.countDown()
        return MockResponse().setSocketPolicy(SocketPolicy.NO_RESPONSE)
      }
    }
    server.start()

    val application = object : Application() {
      override fun getCacheDir(): File = cache.root
    }
    RaiseRequestsAtOnce().onCreate(application)
    client = OkHttpClientProvider.createClient(application)
  }

  @After
  fun close() {
    client.dispatcher.cancelAll()
    server.shutdown()
    OkHttpClientProvider.setOkHttpClientFactory(null)
  }

  @Test
  fun `twenty live connections to one host open, and a save past them is answered`() {
    repeat(LIVE_CONNECTIONS) { ask(Request.Builder().url(server.url("/live")).build()) {} }
    assertTrue(lives.await(5, TimeUnit.SECONDS))

    val saved = CountDownLatch(1)
    ask(Request.Builder().url(server.url("/save")).post("{}".toRequestBody()).build()) {
      saved.countDown()
    }

    assertTrue(saved.await(2, TimeUnit.SECONDS))
  }

  private fun ask(request: Request, answered: () -> Unit) {
    client.newCall(request).enqueue(
      object : Callback {
        override fun onFailure(call: Call, e: IOException) = Unit

        override fun onResponse(call: Call, response: Response) {
          response.close()
          answered()
        }
      },
    )
  }
}
