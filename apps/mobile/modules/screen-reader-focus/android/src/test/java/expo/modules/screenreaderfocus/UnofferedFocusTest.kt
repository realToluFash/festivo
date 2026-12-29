package expo.modules.screenreaderfocus

import android.app.Activity
import android.os.Build
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ScrollView
import expo.modules.core.ModuleRegistry
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.ModulesProvider
import expo.modules.kotlin.modules.Module
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.util.ReflectionHelpers
import java.lang.ref.WeakReference

/** A 400-high page out of touch mode, with nothing focused and a row 800 down that turns focusable once it has loaded. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], shadows = [SheetTurnFocusTest.ShadowAppContext::class])
class UnofferedFocusTest {
  private val activity = Robolectric.buildActivity(Activity::class.java).setup().windowFocusChanged(true).get()
  private val modules = object : ModulesProvider {
    override fun getModulesMap() = emptyMap<Class<out Module>, String?>()
  }
  private val root = FrameLayout(activity).also(activity::setContentView)
  private val scroll = ScrollView(activity).apply { isFocusable = false }
  private val row = View(activity)

  @Test
  fun `Android focuses a late row and scrolls to it in a plain view`() {
    draw(FrameLayout(activity))

    row.isFocusable = true

    assertSame(row, root.findFocus())
    assertTrue(scroll.scrollY > 0)
  }

  @Test
  fun `a late row leaves the page at its top`() {
    draw(unoffered())

    row.isFocusable = true

    assertNull(root.findFocus())
    assertEquals(0, scroll.scrollY)
  }

  @Test
  fun `a move to the row still scrolls to it`() {
    draw(unoffered())
    row.isFocusable = true

    row.requestFocus()

    assertSame(row, root.findFocus())
    assertTrue(scroll.scrollY > 0)
  }

  @Test
  fun `Android shades a focused page in a plain view`() {
    draw(FrameLayout(activity))

    focusPage()

    assertNotNull(shadeOn(scroll))
  }

  @Test
  fun `a focused page is not shaded`() {
    draw(unoffered())

    focusPage()

    assertNull(shadeOn(scroll))
  }

  @Test
  fun `a row focused after the page keeps its own shade`() {
    draw(unoffered())
    focusPage()
    row.isFocusable = true

    row.requestFocus()

    assertSame(row, root.findFocus())
    assertNotNull(shadeOn(row))
    assertNull(shadeOn(scroll))
  }

  @Test
  fun `Android 7 has no shade to turn off, so the page is left alone`() {
    draw(unoffered())

    onSdk(Build.VERSION_CODES.N_MR1) { focusPage() }

    assertTrue(scroll.defaultFocusHighlightEnabled)
  }

  private fun onSdk(sdk: Int, act: () -> Unit) {
    val actual = Build.VERSION.SDK_INT
    ReflectionHelpers.setStaticField(Build.VERSION::class.java, "SDK_INT", sdk)
    try {
      act()
    } finally {
      ReflectionHelpers.setStaticField(Build.VERSION::class.java, "SDK_INT", actual)
    }
  }

  private fun focusPage() {
    scroll.isFocusable = true
    scroll.requestFocus()
    assertSame(scroll, root.findFocus())
  }

  private fun shadeOn(view: View): Any? = ReflectionHelpers.getField(view, "mDefaultFocusHighlight")

  private fun unoffered() = UnofferedFocusView(
    activity,
    AppContext(modules, ModuleRegistry(emptyList(), emptyList()), WeakReference(null)),
  )

  private fun draw(page: ViewGroup) {
    val body = FrameLayout(activity)
    body.addView(row, FrameLayout.LayoutParams(100, 40).apply { topMargin = 800 })
    scroll.addView(body, FrameLayout.LayoutParams(400, 1200))
    page.addView(scroll, FrameLayout.LayoutParams(400, 400))
    root.addView(page, FrameLayout.LayoutParams(400, 400))
    leaveTouchMode()
    val exactly = View.MeasureSpec.makeMeasureSpec(400, View.MeasureSpec.EXACTLY)
    root.measure(exactly, exactly)
    root.layout(0, 0, 400, 400)
    scroll.measure(exactly, exactly)
    scroll.layout(0, 0, 400, 400)
    root.findFocus()?.clearFocus()
    assertNull(root.findFocus())
  }

  private fun leaveTouchMode() {
    val attachInfo = ReflectionHelpers.getField<Any>(root, "mAttachInfo")
    ReflectionHelpers.setField(attachInfo, "mInTouchMode", false)
  }
}
