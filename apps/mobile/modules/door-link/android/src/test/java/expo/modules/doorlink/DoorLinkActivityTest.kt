package expo.modules.doorlink

import android.content.ComponentName
import android.content.Intent
import android.content.IntentFilter
import android.net.Uri
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class DoorLinkActivityTest {
  private val app = ComponentName(RuntimeEnvironment.getApplication(), "com.soirely.app.MainActivity")

  @Before
  fun installApp() {
    val packages = shadowOf(RuntimeEnvironment.getApplication().packageManager)
    packages.addActivityIfNotPresent(app)
    packages.addIntentFilterForActivity(
      app,
      IntentFilter(Intent.ACTION_MAIN).apply { addCategory(Intent.CATEGORY_LAUNCHER) },
    )
  }

  @Test
  fun `a door code opens the app on its link`() {
    val opened = openedBy("https://soirely.test/d/K7P2QX9M")

    assertEquals(app, opened.component)
    assertEquals(Uri.parse("https://soirely.test/d/K7P2QX9M"), opened.data)
    assertNull(opened.selector)
  }

  @Test
  fun `the check-in return opens the browser on its link`() = assertBrowser("https://soirely.test/d/in/12345")

  @Test
  fun `a seven-character code and a slash open the browser`() = assertBrowser("https://soirely.test/d/K7P2QX9/")

  private fun assertBrowser(link: String) {
    val opened = openedBy(link)

    assertNull(opened.component)
    assertEquals(Uri.parse(link), opened.data)
    assertEquals("http", opened.selector?.scheme)
    assertTrue(opened.selector!!.hasCategory(Intent.CATEGORY_BROWSABLE))
  }

  private fun openedBy(link: String): Intent {
    val activity = Robolectric.buildActivity(
      DoorLinkActivity::class.java,
      Intent(Intent.ACTION_VIEW, Uri.parse(link)),
    ).create().get()

    assertTrue(activity.isFinishing)
    return shadowOf(activity).nextStartedActivity
  }
}
