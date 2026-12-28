package expo.modules.screenreaderfocus

import android.app.Activity
import android.content.Context
import android.view.InputEvent
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ScrollView
import expo.modules.core.ModuleRegistry
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.ModulesProvider
import expo.modules.kotlin.modules.Module
import org.junit.Assert.assertSame
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowLooper
import java.lang.ref.WeakReference

/** A 300-wide page beside a sidebar: the header's Back and +, then the search field and the Past tab. Keys go in at the window, as a keyboard's do. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], shadows = [SheetTurnFocusTest.ShadowAppContext::class])
class HeaderExitTest {
  private val activity = Robolectric.buildActivity(Activity::class.java).setup().windowFocusChanged(true).get()
  private val modules = object : ModulesProvider {
    override fun getModulesMap() = emptyMap<Class<out Module>, String?>()
  }
  private val root = FrameLayout(activity).also(activity::setContentView)
  private val header = HeaderExitView(
    activity,
    AppContext(modules, ModuleRegistry(emptyList(), emptyList()), WeakReference(null)),
  )
  private val scroll = SelfSearchingScrollView(activity)
  private val body = FrameLayout(activity)
  private val back = stop(header, 0, 0, 100, 40)
  private val add = stop(header, 200, 0, 100, 40)
  private val search = stop(body, 0, 60, 100, 40)
  private val past = stop(body, 0, 120, 100, 40)

  init {
    root.addView(scroll, place(100, 0, 300, 400))
    scroll.addView(body)
    body.addView(header, place(0, 0, 300, 40))
  }

  @Test
  fun `Shift-Tab leaves the header's first control for the sidebar`() {
    val sidebar = stop(root, 0, 0, 100, 40)
    scroll.inside[View.FOCUS_BACKWARD] = add

    press(from = back, modifiers = KeyEvent.META_SHIFT_ON)

    assertSame(sidebar, root.findFocus())
  }

  @Test
  fun `Tab leaves the scroll view's last control, though its own search answers with the header`() {
    val sidebar = stop(root, 0, 0, 100, 40)
    scroll.inside[View.FOCUS_FORWARD] = add

    press(from = past)

    assertSame(sidebar, root.findFocus())
  }

  @Test
  fun `Tab goes on to a row the list has clipped away`() {
    stop(root, 0, 0, 100, 40)
    val clipped = clippedRow()
    scroll.inside[View.FOCUS_FORWARD] = clipped

    press(from = past)

    assertSame(clipped, root.findFocus())
  }

  @Test
  fun `Tab goes on to a clipped row when the search forward answers with the header`() {
    stop(root, 0, 0, 100, 40)
    val clipped = clippedRow()
    scroll.inside[View.FOCUS_FORWARD] = add
    scroll.inside[View.FOCUS_DOWN] = clipped

    press(from = past)

    assertSame(clipped, root.findFocus())
  }

  @Test
  fun `Tab leaves after the last stop, though one it has already passed sits below`() {
    val sidebar = stop(root, 0, 0, 100, 40)
    val group = FrameLayout(activity).also { body.addView(it, place(0, 180, 300, 100)) }
    val guest = stop(group, 0, 0, 300, 60)
    val showAll = stop(group, 0, 59, 100, 41)
    scroll.inside[View.FOCUS_FORWARD] = add
    scroll.inside[View.FOCUS_DOWN] = showAll

    press(from = showAll)
    assertSame(guest, root.findFocus())

    press(from = guest)
    assertSame(sidebar, root.findFocus())
  }

  @Test
  fun `a move inside the scroll view stays Android's`() {
    stop(root, 0, 0, 100, 40)

    press(from = back)
    assertSame(add, root.findFocus())

    press(from = add)
    assertSame(search, root.findFocus())

    press(from = search, modifiers = KeyEvent.META_SHIFT_ON)
    assertSame(add, root.findFocus())
  }

  @Test
  fun `Tab goes round when nothing outside the scroll view takes focus`() {
    press(from = past)

    assertSame(back, root.findFocus())
  }

  private fun press(from: View, modifiers: Int = 0) {
    layOut()
    from.requestFocus()
    assertSame(from, root.findFocus())
    for (action in listOf(KeyEvent.ACTION_DOWN, KeyEvent.ACTION_UP)) {
      toWindow(KeyEvent(0, 0, action, KeyEvent.KEYCODE_TAB, 0, modifiers))
    }
  }

  private fun toWindow(event: KeyEvent) {
    val window = root.rootView.parent
    window.javaClass.getMethod("dispatchInputEvent", InputEvent::class.java).invoke(window, event)
    ShadowLooper.idleMainLooper()
  }

  /** Placed, but out of Android's own search, as a clipped row is until React Native's brings it back. */
  private fun clippedRow() = stop(body, 0, 180, 100, 40).also { it.visibility = View.INVISIBLE }

  private fun stop(parent: ViewGroup, left: Int, top: Int, width: Int, height: Int) =
    View(activity).apply {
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
    root.measure(
      View.MeasureSpec.makeMeasureSpec(400, View.MeasureSpec.EXACTLY),
      View.MeasureSpec.makeMeasureSpec(400, View.MeasureSpec.EXACTLY),
    )
    root.layout(0, 0, 400, 400)
    for (index in 0 until header.childCount) {
      val child = header.getChildAt(index)
      val at = child.layoutParams as ViewGroup.MarginLayoutParams
      child.layout(at.leftMargin, at.topMargin, at.leftMargin + at.width, at.topMargin + at.height)
    }
  }

  /** React Native's ScrollView: an answer outside itself is dropped for one its own search finds inside. */
  private class SelfSearchingScrollView(context: Context) : ScrollView(context) {
    val inside = mutableMapOf<Int, View>()

    override fun focusSearch(focused: View, direction: Int): View? {
      val next = super.focusSearch(focused, direction)
      if (next != null && generateSequence(next.parent) { it.parent }.any { it === this }) return next
      return inside[direction]?.also { it.visibility = View.VISIBLE } ?: next
    }
  }
}
