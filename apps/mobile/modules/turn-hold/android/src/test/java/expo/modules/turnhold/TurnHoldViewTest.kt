package expo.modules.turnhold

import android.app.Activity
import android.content.res.Configuration
import android.graphics.Insets
import android.view.View
import android.view.WindowInsets
import expo.modules.core.ModuleRegistry
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.ModulesProvider
import expo.modules.kotlin.modules.Module
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.Implementation
import org.robolectric.annotation.Implements
import org.robolectric.shadows.ShadowSystemClock
import org.robolectric.shadows.ShadowViewRootImpl
import java.lang.ref.WeakReference
import java.time.Duration

@RunWith(RobolectricTestRunner::class)
@Config(
  sdk = [35],
  qualifiers = "xxhdpi",
  shadows = [TurnHoldViewTest.ShadowAppContext::class, TurnHoldViewTest.ShadowWindow::class],
)
class TurnHoldViewTest {
  private val portrait = PageSides(landscape = false, left = 0.0, right = 0.0)
  private val landscape = PageSides(landscape = true, left = 47.0, right = 48.0)

  @Test
  fun `a settled page draws`() = withHoldView { view ->
    view.page = portrait
    assertTrue(draws(view))
  }

  @Test
  fun `a turned page is refused until it has the new sides`() = withHoldView { view ->
    view.page = portrait
    turnToLandscape(view)
    assertFalse(draws(view))

    view.page = landscape
    assertTrue(draws(view))
  }

  @Test
  fun `a page that takes a second and a half to turn is still refused`() = withHoldView { view ->
    view.page = portrait
    turnToLandscape(view)
    ShadowSystemClock.advanceBy(Duration.ofMillis(1500))
    assertFalse(draws(view))
  }

  @Test
  fun `a page that first draws late is drawn before Android stops waiting`() = withHoldView { view ->
    view.page = portrait
    turnToLandscape(view)
    ShadowSystemClock.advanceBy(Duration.ofMillis(700))
    assertFalse(draws(view))

    ShadowSystemClock.advanceBy(Duration.ofMillis(1000))
    assertTrue(draws(view))
  }

  private fun withHoldView(check: (TurnHoldView) -> Unit) {
    Robolectric.buildActivity(Activity::class.java).setup().use { controller ->
      val view = TurnHoldView(
        controller.get(),
        AppContext(object : ModulesProvider {
          override fun getModulesMap() = emptyMap<Class<out Module>, String?>()
        }, ModuleRegistry(emptyList(), emptyList()), WeakReference(null)),
      )
      controller.get().setContentView(view)
      assertTrue(view.isAttachedToWindow)
      resize(view, width = 1080, height = 2400)
      ShadowWindow.insets = sides(cutoutLeft = 0, barRight = 0)
      check(view)
    }
  }

  private fun turnToLandscape(view: View) {
    view.rootView.dispatchConfigurationChanged(
      Configuration(view.resources.configuration).apply { orientation = Configuration.ORIENTATION_LANDSCAPE },
    )
    resize(view, width = 2400, height = 1080)
    ShadowWindow.insets = sides(cutoutLeft = 141, barRight = 144)
  }

  private fun resize(view: View, width: Int, height: Int) = view.rootView.layout(0, 0, width, height)

  private fun sides(cutoutLeft: Int, barRight: Int): WindowInsets = WindowInsets.Builder()
    .setInsets(WindowInsets.Type.displayCutout(), Insets.of(cutoutLeft, 0, 0, 0))
    .setInsets(WindowInsets.Type.navigationBars(), Insets.of(0, 0, barRight, 0))
    .build()

  private fun draws(view: View) = !view.viewTreeObserver.dispatchOnPreDraw()

  @Implements(className = "android.view.ViewRootImpl")
  class ShadowWindow : ShadowViewRootImpl() {
    @Implementation
    fun getWindowInsets(forceConstruct: Boolean): WindowInsets = insets

    companion object {
      var insets: WindowInsets = WindowInsets.Builder().build()
    }
  }

  @Implements(AppContext::class)
  class ShadowAppContext {
    @Implementation
    fun __constructor__(
      modulesProvider: ModulesProvider,
      legacyModuleRegistry: ModuleRegistry,
      reactContextHolder: WeakReference<*>,
    ) = Unit
  }
}
