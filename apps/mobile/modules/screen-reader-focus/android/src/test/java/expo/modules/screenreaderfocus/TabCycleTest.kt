package expo.modules.screenreaderfocus

import android.app.Activity
import android.view.KeyEvent
import android.view.View
import android.widget.LinearLayout
import android.widget.ScrollView
import com.facebook.react.R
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
class TabCycleTest {
  private val activity = Robolectric.buildActivity(Activity::class.java).setup().get()
  private val root = LinearLayout(activity).apply { orientation = LinearLayout.VERTICAL }
  private val cycle = TabCycle("page", "bar")

  @Test
  fun `cycles through counts sections alerts and tabs in both directions`() {
    activity.setContentView(root)
    for (alerts in listOf(false, true)) {
      for (kitchenItems in listOf(false, true)) {
        root.removeAllViews()
        val page = group(root, "page")
        val scroll = ScrollView(activity).also { page.addView(it) }
        val body = LinearLayout(activity).apply { orientation = LinearLayout.VERTICAL }
        scroll.addView(body)
        val top = List(4) { stop(body) }
        val counts = group(body, "counts")
        val countStops = List(5) { stop(counts) }
        val sections = group(body, "sections")
        val sectionStops = List(3) { stop(sections) }
        val kitchen = group(body, "kitchen")
        val kitchenStops = if (kitchenItems) listOf(stop(kitchen)) else emptyList()
        val alertCard = group(body, "alerts")
        val alertStops = if (alerts) List(2) { stop(alertCard) } else emptyList()
        val bar = group(root, "bar")
        val tabs = List(3) { stop(bar) }
        stop(group(root, "floor")).visibility = View.GONE
        val order = top + countStops + sectionStops + kitchenStops + alertStops + tabs

        assertTrue(order.first().requestFocus())
        for (target in order.drop(1) + order.first()) {
          assertTrue(cycle.move(root, root.findFocus(), tab()))
          assertSame(target, root.findFocus())
        }
        for (target in order.drop(1).asReversed() + order.first()) {
          assertTrue(cycle.move(root, root.findFocus(), tab(KeyEvent.META_SHIFT_ON)))
          assertSame(target, root.findFocus())
        }
      }
    }
  }

  @Test
  fun `cycles through Team sections kitchen and the tab bar in both directions`() {
    activity.setContentView(root)
    val page = group(root, "page")
    val scroll = ScrollView(activity).also { page.addView(it) }
    val body = LinearLayout(activity).apply { orientation = LinearLayout.VERTICAL }
    scroll.addView(body)
    val back = stop(body)
    val sections = group(body, "sections")
    val garden = group(sections, "garden")
    val gardenRow = stop(garden)
    val moveToGarden = stop(garden)
    val kitchen = group(body, "kitchen")
    val pass = group(kitchen, "pass")
    val passRow = stop(pass)
    val moveToPass = stop(pass)
    val grill = group(kitchen, "grill")
    val grillRow = stop(grill)
    val moveToGrill = stop(grill)
    val bar = group(root, "bar")
    val next = stop(bar)
    val floor = stop(bar)
    val service = stop(bar)
    val team = stop(bar)
    val order = listOf(
      back, gardenRow, moveToGarden, passRow, moveToPass, grillRow, moveToGrill,
      next, floor, service, team,
    )

    assertTrue(back.requestFocus())
    for (target in order.drop(1) + back) {
      assertTrue(cycle.move(root, root.findFocus(), tab()))
      assertSame(target, root.findFocus())
    }
    for (target in order.drop(1).asReversed() + back) {
      assertTrue(cycle.move(root, root.findFocus(), tab(KeyEvent.META_SHIFT_ON)))
      assertSame(target, root.findFocus())
    }
  }

  @Test
  fun `reads the mounted controls on each Tab and leaves other keys and views alone`() {
    activity.setContentView(root)
    val page = group(root, "page")
    val back = stop(page)
    val hidden = stop(page).apply { visibility = View.GONE }
    val bar = group(root, "bar")
    val floor = stop(bar)
    val outside = stop(root)
    assertTrue(back.requestFocus())

    assertFalse(cycle.move(root, back, tab(KeyEvent.META_CTRL_ON)))
    assertFalse(cycle.move(root, outside, tab()))
    assertSame(back, root.findFocus())
    assertTrue(cycle.move(root, back, tab()))
    assertSame(floor, root.findFocus())

    hidden.visibility = View.VISIBLE
    assertTrue(cycle.move(root, floor, tab(KeyEvent.META_SHIFT_ON)))
    assertSame(hidden, root.findFocus())
  }

  private fun tab(modifiers: Int = 0) =
    KeyEvent(0L, 0L, KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_TAB, 0, modifiers)

  private fun group(parent: LinearLayout, id: String) =
    LinearLayout(activity).apply {
      orientation = LinearLayout.VERTICAL
      setTag(R.id.view_tag_native_id, id)
      parent.addView(this)
    }

  private fun stop(parent: LinearLayout) =
    View(activity).apply {
      isFocusableInTouchMode = true
      parent.addView(this, 40, 40)
    }
}
