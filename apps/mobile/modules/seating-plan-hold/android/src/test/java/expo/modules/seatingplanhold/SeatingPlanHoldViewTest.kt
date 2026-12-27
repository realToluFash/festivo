package expo.modules.seatingplanhold

import android.app.Activity
import android.content.Context
import android.os.Looper
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.widget.LinearLayout
import android.widget.ScrollView
import expo.modules.core.ModuleRegistry
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.ModulesProvider
import expo.modules.kotlin.modules.Module
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.Implementation
import org.robolectric.annotation.Implements
import java.lang.ref.WeakReference

private const val WIDTH = 400
private const val VIEWPORT_HEIGHT = 440
private const val HOLD_HEIGHT = 300
private const val BELOW_HEIGHT = 1000
private const val ON_THE_PLAN = 250f
private const val BELOW_THE_PLAN = 400f
private const val FLICK = 200f

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], shadows = [SeatingPlanHoldViewTest.ShadowAppContext::class])
class SeatingPlanHoldViewTest {
  private val activity = Robolectric.buildActivity(Activity::class.java).setup().get()
  private val modules = object : ModulesProvider {
    override fun getModulesMap() = emptyMap<Class<out Module>, String?>()
  }
  private val hold = SeatingPlanHoldView(
    activity,
    AppContext(modules, ModuleRegistry(emptyList(), emptyList()), WeakReference(null)),
  )
  private val plan = Plan(activity)
  private val page = ScrollView(activity)

  @Before
  fun layOutThePage() {
    hold.addView(plan)
    val column = LinearLayout(activity).apply {
      orientation = LinearLayout.VERTICAL
      addView(hold, LinearLayout.LayoutParams(WIDTH, HOLD_HEIGHT))
      addView(View(activity), LinearLayout.LayoutParams(WIDTH, BELOW_HEIGHT))
    }
    page.addView(column)
    activity.setContentView(page, ViewGroup.LayoutParams(WIDTH, VIEWPORT_HEIGHT))
    shadowOf(Looper.getMainLooper()).idle()
    plan.layout(0, 0, WIDTH, HOLD_HEIGHT)

    assertEquals(VIEWPORT_HEIGHT, page.height)
    assertTrue(page.canScrollVertically(1))
  }

  @Test
  fun `a flick on the plan reaches the plan and leaves the page still`() {
    touch(MotionEvent.ACTION_DOWN, ON_THE_PLAN)
    touch(MotionEvent.ACTION_MOVE, ON_THE_PLAN - FLICK)

    assertEquals(listOf(MotionEvent.ACTION_DOWN, MotionEvent.ACTION_MOVE), plan.touches)
    assertEquals(0, page.scrollY)
  }

  @Test
  fun `a late release from React Native does not let the page take the flick`() {
    touch(MotionEvent.ACTION_DOWN, ON_THE_PLAN)
    // ViewGroup drops a release it never saw claimed, so the claim has to come first.
    hold.requestDisallowInterceptTouchEvent(true)
    hold.requestDisallowInterceptTouchEvent(false)
    touch(MotionEvent.ACTION_MOVE, ON_THE_PLAN - FLICK)

    assertEquals(listOf(MotionEvent.ACTION_DOWN, MotionEvent.ACTION_MOVE), plan.touches)
    assertEquals(0, page.scrollY)
  }

  @Test
  fun `a drag outside the plan scrolls the page once the plan is let go`() {
    touch(MotionEvent.ACTION_DOWN, ON_THE_PLAN)
    touch(MotionEvent.ACTION_MOVE, ON_THE_PLAN - FLICK)
    touch(MotionEvent.ACTION_UP, ON_THE_PLAN - FLICK)
    assertEquals(0, page.scrollY)

    touch(MotionEvent.ACTION_DOWN, BELOW_THE_PLAN)
    touch(MotionEvent.ACTION_MOVE, BELOW_THE_PLAN - FLICK)

    assertTrue(page.scrollY > 0)
  }

  private var now = 0L

  private fun touch(action: Int, y: Float) {
    now += 16
    val event = MotionEvent.obtain(now, now, action, WIDTH / 2f, y, 0)
    page.dispatchTouchEvent(event)
    event.recycle()
  }

  private class Plan(context: Context) : View(context) {
    val touches = mutableListOf<Int>()

    override fun onTouchEvent(event: MotionEvent): Boolean {
      touches += event.actionMasked
      return true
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
