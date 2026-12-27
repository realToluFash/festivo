package expo.modules.screenreaderfocus

import android.app.Activity
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ScrollView
import org.junit.Assert.assertFalse
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class HeaderExitTest {
  private val activity = Robolectric.buildActivity(Activity::class.java).setup().get()
  private val root = FrameLayout(activity).also(activity::setContentView)
  private val header = FrameLayout(activity)

  @Test
  fun `Shift-Tab leaves the header's first control for the sidebar`() {
    val sidebar = stop(root, 0, 0, 100, 40)
    val first = page()
    layOut()
    first.requestFocus()

    assertTrue(leaveScrollBackward(header, tab(KeyEvent.META_SHIFT_ON)))
    assertSame(sidebar, root.findFocus())
  }

  @Test
  fun `leaves a move inside the scroll view, and Tab forward, to Android`() {
    stop(root, 0, 0, 100, 40)
    val first = page()
    val second = header.getChildAt(1)
    layOut()

    second.requestFocus()
    assertFalse(leaveScrollBackward(header, tab(KeyEvent.META_SHIFT_ON)))
    assertSame(second, root.findFocus())

    first.requestFocus()
    assertFalse(leaveScrollBackward(header, tab()))
    assertFalse(leaveScrollBackward(header, tab(KeyEvent.META_SHIFT_ON, KeyEvent.ACTION_UP)))
    assertSame(first, root.findFocus())
  }

  @Test
  fun `does nothing with no focus in the header, or nothing outside the scroll view`() {
    val first = page()
    val body = (header.parent as ViewGroup).getChildAt(1)
    layOut()

    body.requestFocus()
    assertFalse(leaveScrollBackward(header, tab(KeyEvent.META_SHIFT_ON)))
    assertSame(body, root.findFocus())

    first.requestFocus()
    assertFalse(leaveScrollBackward(header, tab(KeyEvent.META_SHIFT_ON)))
    assertSame(first, root.findFocus())
  }

  private fun page(): View {
    val scroll = ScrollView(activity)
    root.addView(scroll, place(100, 0, 300, 400))
    val body = FrameLayout(activity).also { scroll.addView(it) }
    body.addView(header, place(0, 0, 300, 40))
    stop(body, 0, 60, 100, 40)
    val first = stop(header, 0, 0, 100, 40)
    stop(header, 120, 0, 100, 40)
    return first
  }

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
  }

  private fun tab(modifiers: Int = 0, action: Int = KeyEvent.ACTION_DOWN) =
    KeyEvent(0, 0, action, KeyEvent.KEYCODE_TAB, 0, modifiers)
}
