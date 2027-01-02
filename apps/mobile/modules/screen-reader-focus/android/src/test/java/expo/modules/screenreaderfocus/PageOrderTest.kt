package expo.modules.screenreaderfocus

import android.app.Activity
import android.content.Context
import android.view.InputEvent
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ScrollView
import com.facebook.react.R
import expo.modules.core.ModuleRegistry
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.ModulesProvider
import expo.modules.kotlin.modules.Module
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowLooper
import java.lang.ref.WeakReference

/** Overview as React Native mounts it: a view as tall as the page beside the controls it holds, under a header with Back and over the tab bar. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], shadows = [SheetTurnFocusTest.ShadowAppContext::class])
class PageOrderTest {
  private val activity = Robolectric.buildActivity(Activity::class.java).setup().windowFocusChanged(true).get()
  private val modules = object : ModulesProvider {
    override fun getModulesMap() = emptyMap<Class<out Module>, String?>()
  }
  private val root = FrameLayout(activity).also(activity::setContentView)
  private val page = UnofferedFocusView(
    activity,
    AppContext(modules, ModuleRegistry(emptyList(), emptyList()), WeakReference(null)),
  )
  private val scroll = SelfSearchingScrollView(activity)
  private val body = FrameLayout(activity)
  private val back = stop("Back", root, 20, 0, 60, 40)
  private val card = stop("card", body, 22, 20, 300, 100)
  private val station = stop("Kitchen station", body, 0, 200, 400, 60)
  private val floor = stop("Floor", body, 0, 261, 400, 60)
  private val pause = stop("Pause", body, 0, 900, 50, 44)
  private val delete = stop("Delete", body, 0, 1000, 110, 44)
  private val tabBar = stop("tab bar", root, 0, 440, 400, 40)

  init {
    root.addView(page, place(0, 40, 400, 400))
    page.addView(scroll)
    scroll.addView(body)
    body.addView(View(activity), 0, place(0, 0, 400, 1100))
  }

  @Test
  fun `Android goes from the header to the foot of the page without a page order`() {
    assertEquals(listOf("Back", "Pause"), walk(from = back, presses = 1))
  }

  @Test
  fun `Tab goes down the page and on to the tab bar`() {
    page.headId = "head"

    assertEquals(ORDER, walk(from = back, presses = ORDER.size - 1))
  }

  @Test
  fun `the first Tab on a page that has just loaded goes to Back`() {
    page.headId = "head"
    openOnScrollView()

    assertEquals(listOf("scroll view", "Back"), press(times = 1))
  }

  @Test
  fun `the first Tab on a page too short to scroll goes to the header too`() {
    page.headId = "head"
    shortenPage()
    openOnScrollView()

    assertEquals(listOf("scroll view", "Back", "card"), press(times = 2))
  }

  @Test
  fun `Android skips the header of a page too short to scroll without a page order`() {
    shortenPage()
    openOnScrollView()

    assertEquals(listOf("scroll view", "card"), press(times = 1))
  }

  @Test
  fun `Shift-Tab goes back up the page and out to the header`() {
    page.headId = "head"
    scroll.inside[View.FOCUS_BACKWARD] = pause

    assertEquals(ORDER.reversed(), walk(from = tabBar, presses = ORDER.size - 1, KeyEvent.META_SHIFT_ON))
  }

  @Test
  fun `a stop further down is scrolled into sight`() {
    page.headId = "head"

    walk(from = floor, presses = 1)

    assertTrue(scroll.scrollY > 0)
  }

  @Test
  fun `a row that is not there leaves the others in order`() {
    page.headId = "head"
    for (row in listOf(station, floor)) {
      row.visibility = View.GONE
      assertEquals(ORDER - (row.tag as String), walk(from = back, presses = ORDER.size - 2))
      row.visibility = View.VISIBLE
    }
  }

  @Test
  fun `the bell beside the card comes before it`() {
    page.headId = "head"
    val end = FrameLayout(activity).apply { setTag(R.id.view_tag_native_id, "head") }
    body.addView(end, 3, place(340, 20, 60, 44))
    stop("bell", end, 0, 0, 44, 44)

    assertEquals(listOf("Back", "bell", "card", "Kitchen station"), walk(from = back, presses = 3))
    assertEquals(listOf("card", "bell", "Back"), walk(from = card, presses = 2, KeyEvent.META_SHIFT_ON))
  }

  @Test
  fun `a button kept only for its room is no stop`() {
    page.headId = "head"
    val unseen = FrameLayout(activity).apply {
      importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
    }
    body.addView(unseen, 2, place(22, 130, 300, 44))
    stop("unseen", unseen, 0, 0, 100, 44)

    assertEquals(listOf("card", "Kitchen station"), walk(from = card, presses = 1))
  }

  @Test
  fun `Tab goes round the scanner through its Back while a result is open`() {
    openResult()
    page.headId = "scan.back"

    assertEquals(listOf("Delete", "Back", "card"), walk(from = delete, presses = 2))
    assertEquals(listOf("card", "Back", "Delete"), walk(from = card, presses = 2, KeyEvent.META_SHIFT_ON))
  }

  @Test
  fun `Android goes round an open result and misses Back without a page order`() {
    openResult()

    assertEquals(listOf("Delete", "card"), walk(from = delete, presses = 1))
    assertEquals(listOf("card", "Delete"), walk(from = card, presses = 1, KeyEvent.META_SHIFT_ON))
  }

  /** The scanner with a result open: Back in the page itself, and a scroll view that looks inside itself again both ways. */
  private fun openResult() {
    body.removeViewAt(0)
    layOut()
    root.removeView(tabBar)
    root.removeView(back)
    back.setTag(R.id.view_tag_native_id, "scan.back")
    page.addView(back, 0)
    scroll.inside[View.FOCUS_FORWARD] = card
    scroll.inside[View.FOCUS_BACKWARD] = delete
  }

  /** Leaves the card and the two rows, as on the Overview held from outside. */
  private fun shortenPage() {
    body.removeViewAt(0)
    body.removeView(pause)
    body.removeView(delete)
  }

  private fun openOnScrollView() {
    scroll.tag = "scroll view"
    scroll.isFocusableInTouchMode = true
    body.visibility = View.GONE
    layOut()
    scroll.requestFocus()
    body.visibility = View.VISIBLE
    layOut()
  }

  private fun walk(from: View, presses: Int, modifiers: Int = 0): List<String> {
    layOut()
    from.requestFocus()
    return press(presses, modifiers)
  }

  private fun press(times: Int, modifiers: Int = 0): List<String> = buildList {
    add(focusedName())
    repeat(times) {
      for (action in listOf(KeyEvent.ACTION_DOWN, KeyEvent.ACTION_UP)) {
        toWindow(KeyEvent(0, 0, action, KeyEvent.KEYCODE_TAB, 0, modifiers))
      }
      add(focusedName())
    }
  }

  private fun focusedName() = root.findFocus()?.tag as String

  private fun toWindow(event: KeyEvent) {
    val window = root.rootView.parent
    window.javaClass.getMethod("dispatchInputEvent", InputEvent::class.java).invoke(window, event)
    ShadowLooper.idleMainLooper()
  }

  private fun stop(name: String, parent: ViewGroup, left: Int, top: Int, width: Int, height: Int) =
    View(activity).apply {
      tag = name
      isFocusable = true
      isFocusableInTouchMode = true
      parent.addView(this, place(left, top, width, height))
    }

  private fun place(left: Int, top: Int, width: Int, height: Int) =
    FrameLayout.LayoutParams(width, height).apply {
      leftMargin = left
      topMargin = top
    }

  private fun layOut() {
    val width = View.MeasureSpec.makeMeasureSpec(400, View.MeasureSpec.EXACTLY)
    root.measure(width, View.MeasureSpec.makeMeasureSpec(480, View.MeasureSpec.EXACTLY))
    root.layout(0, 0, 400, 480)
    scroll.measure(width, View.MeasureSpec.makeMeasureSpec(400, View.MeasureSpec.EXACTLY))
    scroll.layout(0, 0, 400, 400)
  }

  /** React Native's ScrollView: an answer outside itself is dropped for one its own search finds inside. */
  private class SelfSearchingScrollView(context: Context) : ScrollView(context) {
    val inside = mutableMapOf<Int, View>()

    override fun focusSearch(focused: View, direction: Int): View? {
      val next = super.focusSearch(focused, direction)
      if (next != null && generateSequence(next.parent) { it.parent }.any { it === this }) return next
      return inside[direction] ?: next
    }
  }

  private companion object {
    val ORDER = listOf("Back", "card", "Kitchen station", "Floor", "Pause", "Delete", "tab bar")
  }
}
