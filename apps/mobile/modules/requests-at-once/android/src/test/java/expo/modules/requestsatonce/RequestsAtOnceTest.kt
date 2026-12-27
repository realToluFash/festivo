package expo.modules.requestsatonce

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
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.io.IOException
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

private const val LIVE_CONNECTIONS = 20

class RequestsAtOnceTest {
  private val lives = CountDownLatch(LIVE_CONNECTIONS)
  private val server = MockWebServer()
  private val client = OkHttpClient()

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
  }

  @After
  fun close() {
    client.dispatcher.cancelAll()
    server.shutdown()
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

  @Test
  fun `an open live connection is still found on the client React Native cancels it on`() {
    ask(Request.Builder().url(server.url("/live")).tag("line").build()) {}

    assertEquals(listOf("line"), client.dispatcher.runningCalls().map { it.request().tag() })
  }

  private fun ask(request: Request, answered: () -> Unit) {
    // As NetworkingModule sends each XMLHttpRequest: a copy of its client, after the custom builder.
    val copy = client.newBuilder().also(moreAtOnce::apply).build()
    copy.newCall(request).enqueue(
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
