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

  @Test
  fun `cycles through the tablet queue rows and buttons before alerts and tabs`() {
    activity.setContentView(root)
    val cycle = TabCycle("page", "bar", "heading")
    for (landscape in listOf(false, true)) {
      for (places in listOf(null, 0, 2)) {
        for (alerts in listOf(false, true)) {
          root.removeAllViews()
          val page = group(root, "page").apply { orientation = LinearLayout.HORIZONTAL }
          val scroll = ScrollView(activity).apply {
            page.addView(this, 320, 180)
          }
          val body = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            scroll.addView(this)
          }
          val back = stop(body)
          val courses = List(3) { stop(body) }
          val thresholds = stop(body)
          val views = group(body, "views")
          val going = stop(views)
          val plan = stop(views).apply { id = View.generateViewId() }
          val list = stop(views)
          val sections = group(body, "sections")
          val sectionStops = List(2) { stop(sections) }
          val detail = if (landscape) group(body, "right-column") else body
          val queueStops = if (places == null) emptyList() else {
            val queue = group(detail, "queue")
            val build = if (places > 1) listOf(stop(queue)) else emptyList()
            build + List(places) { index ->
              val row = group(queue, "row-$index")
              listOf(stop(row), stop(row), stop(row))
            }.flatten()
          }
          queueStops.lastOrNull()?.nextFocusForwardId = plan.id
          val alertStops = if (alerts) List(2) { stop(group(detail, "alerts-$it")) } else emptyList()
          val heading = if (landscape) LinearLayout(activity).apply {
            isFocusable = true
            setTag(R.id.view_tag_native_id, "heading")
          } else null
          val panelStops = if (heading != null) {
            val panelScroll = ScrollView(activity).also { page.addView(it, 160, 180) }
            val panel = LinearLayout(activity).apply {
              orientation = LinearLayout.VERTICAL
              panelScroll.addView(this)
            }
            panel.addView(heading, 40, 40)
            val beforeClose = stop(panel).apply {
              importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
            }
            val close = stop(panel).apply { id = View.generateViewId() }
            beforeClose.nextFocusForwardId = close.id
            val actions = List(3) { stop(panel) }
            val panelEnd = stop(panel).apply {
              id = View.generateViewId()
              importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
            }
            actions.last().nextFocusForwardId = panelEnd.id
            listOf(close) + actions
          } else emptyList()
          val bar = group(root, "bar")
          val tabs = List(4) { stop(bar) }
          val order = listOf(back) + courses + listOf(thresholds, going, plan, list) +
            sectionStops + queueStops + alertStops + panelStops + tabs

          assertTrue(back.requestFocus())
          for (target in order.drop(1) + back) {
            assertTrue(cycle.move(root, root.findFocus(), tab()))
            assertSame(target, root.findFocus())
          }
          for (target in order.drop(1).asReversed() + back) {
            assertTrue(cycle.move(root, root.findFocus(), tab(KeyEvent.META_SHIFT_ON)))
            assertSame(target, root.findFocus())
          }
          if (heading != null) {
            assertTrue(heading.requestFocus())
            assertTrue(cycle.move(root, root.findFocus(), tab()))
            assertSame(panelStops.first(), root.findFocus())
            assertTrue(heading.requestFocus())
            assertTrue(cycle.move(root, root.findFocus(), tab(KeyEvent.META_SHIFT_ON)))
            assertSame(order[order.indexOf(panelStops.first()) - 1], root.findFocus())
          }

          page.setTag(R.id.view_tag_native_id, null)
          assertFalse(cycle.move(root, back, tab()))
          assertFalse(cycle.move(root, tabs.first(), tab(KeyEvent.META_SHIFT_ON)))
        }
      }
    }
  }

  @Test
  fun `cycles through empty Plan and List and the visible tabs in both directions`() {
    activity.setContentView(root)
    for (landscape in listOf(false, true)) {
      for (showingPlan in listOf(false, true)) {
        for (alerts in listOf(false, true)) {
          root.removeAllViews()
          val page = group(root, "page")
          val scroll = ScrollView(activity).also { page.addView(it, 320, 180) }
          val body = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            scroll.addView(this)
          }
          val back = stop(body)
          val courses = List(3) { stop(body) }
          stop(body).isEnabled = false
          val thresholds = stop(body)
          val views = group(body, "views")
          val going = stop(views)
          val plan = stop(views)
          val list = stop(views)
          val columns = group(body, "columns").apply {
            orientation = if (landscape) LinearLayout.HORIZONTAL else LinearLayout.VERTICAL
          }
          val emptyCard = group(columns, if (showingPlan) "empty-plan" else "empty-list")
          emptyCard.addView(View(activity))
          val showList = if (showingPlan) listOf(stop(emptyCard)) else emptyList()
          val alertButtons = if (alerts) List(2) { stop(group(columns, "alert-$it")) } else emptyList()
          val bar = group(root, "bar")
          val tabs = List(4) { stop(bar) }
          val order = listOf(back) + courses + listOf(thresholds, going, plan, list) +
            showList + alertButtons + tabs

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
      }
    }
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
