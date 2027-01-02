package expo.modules.screenreaderfocus

import android.app.Activity
import android.view.View
import android.view.ViewGroup
import android.view.accessibility.AccessibilityManager
import android.widget.FrameLayout
import com.facebook.react.R
import expo.modules.core.ModuleRegistry
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.ModulesProvider
import expo.modules.kotlin.modules.Module
import org.junit.Assert.assertFalse
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.util.ReflectionHelpers
import java.lang.ref.WeakReference

/** A page out of touch mode: Back, Currency, the card with its dates, All dates. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], shadows = [SheetTurnFocusTest.ShadowAppContext::class])
class RetryFocusTest {
  private val activity = Robolectric.buildActivity(Activity::class.java).setup().windowFocusChanged(true).get()
  private val modules = object : ModulesProvider {
    override fun getModulesMap() = emptyMap<Class<out Module>, String?>()
  }
  private val root = FrameLayout(activity).also(activity::setContentView)
  private val back = stop(root, 0)
  private val currency = stop(root, 50)
  private val card = FrameLayout(activity).apply { setTag(R.id.view_tag_native_id, "card") }
  private val dates = RetryFocusView(
    activity,
    AppContext(modules, ModuleRegistry(emptyList(), emptyList()), WeakReference(null)),
  ).apply {
    retryId = "retry"
    cardId = "card"
    rowPrefix = "opens."
  }
  private var retry = View(activity)
  private val allDates: View

  init {
    place(root, card, 100, 300)
    place(card, dates, 100, 200)
    allDates = stop(root, 450)
    retry = stop(dates, 0, "retry")
    ReflectionHelpers.setField(ReflectionHelpers.getField<Any>(root, "mAttachInfo"), "mInTouchMode", false)
    retry.requestFocus()
    assertSame(retry, root.findFocus())
  }

  @Test
  fun `Android sends the keys to the top when a focused Try again goes`() {
    dates.removeView(retry)

    assertSame(back, root.findFocus())
  }

  @Test
  fun `the keys wait in the card while the dates load`() {
    load()

    assertSame(dates, root.findFocus())
  }

  @Test
  fun `the keys stay put until the retry has begun`() {
    RetryFocusView.holdFrom(retry)
    draw()

    assertSame(dates, root.findFocus())
  }

  @Test
  fun `another failure puts the keys on the new Try again, time after time`() {
    repeat(2) {
      load()
      retry = stop(dates, 0, "retry")
      answer()

      assertSame(retry, root.findFocus())
      assertFalse(dates.isFocusable)
    }
  }

  @Test
  fun `a failure drawn together with its loading still hands the keys back`() {
    RetryFocusView.holdFrom(retry)
    dates.asked++
    draw()

    assertSame(retry, root.findFocus())
  }

  @Test
  fun `the keys land on the first row that opens something`() {
    load()
    stop(dates, 0, "informational").isFocusable = false
    val share = stop(dates, 50, "opens.shareTables")
    stop(dates, 100, "opens.kitchen")
    answer()

    assertSame(share, root.findFocus())
  }

  @Test
  fun `a disabled row is passed over`() {
    load()
    stop(dates, 0, "opens.shareTables").isEnabled = false
    val kitchen = stop(dates, 50, "opens.kitchen")
    answer()

    assertSame(kitchen, root.findFocus())
  }

  @Test
  fun `a row above the dates comes first, as it is drawn`() {
    val messages = stop(card, 50, "opens.messages", at = 0)
    load()
    stop(dates, 0, "opens.shareTables")
    answer()

    assertSame(messages, root.findFocus())
  }

  @Test
  fun `with nothing to open the keys go to the next control after the card`() {
    stop(card, 50, "messagesRetry", at = 0)
    load()
    stop(dates, 0, "informational").isFocusable = false
    answer()

    assertSame(allDates, root.findFocus())
    assertFalse(dates.isFocusable)
  }

  @Test
  fun `with nothing to open a stop below the dates in the card is passed over`() {
    stop(card, 310, "other")
    load()
    answer()

    assertSame(allDates, root.findFocus())
  }

  @Test
  fun `keys moved elsewhere while the dates load stay there`() {
    load()
    currency.requestFocus()
    stop(dates, 0, "opens.shareTables")
    answer()

    assertSame(currency, root.findFocus())
    assertFalse(dates.isFocusable)
  }

  @Test
  fun `a Try again without the keys takes none`() {
    currency.requestFocus()
    load()

    assertSame(currency, root.findFocus())
    assertFalse(dates.isFocusable)
  }

  @Test
  fun `TalkBack gets no stop on the card`() {
    shadowOf(activity.getSystemService(AccessibilityManager::class.java)!!).setTouchExplorationEnabled(true)
    RetryFocusView.holdFrom(retry)

    assertFalse(dates.isFocusable)
    assertTrue(retry.isFocused)
  }

  private fun load() {
    RetryFocusView.holdFrom(retry)
    dates.asked++
    dates.pending = true
    dates.removeView(retry)
    draw()
  }

  private fun answer() {
    dates.pending = false
    draw()
  }

  private fun draw() {
    root.viewTreeObserver.dispatchOnPreDraw()
  }

  private fun stop(holder: ViewGroup, top: Int, id: String? = null, at: Int = -1) = View(activity).apply {
    setTag(R.id.view_tag_native_id, id)
    isFocusable = true
    place(holder, this, top, 40, at)
  }

  private fun place(holder: ViewGroup, view: View, top: Int, height: Int, at: Int = -1) {
    holder.addView(view, at, FrameLayout.LayoutParams(400, height).apply { topMargin = top })
    view.layout(0, top, 400, top + height)
  }
}
