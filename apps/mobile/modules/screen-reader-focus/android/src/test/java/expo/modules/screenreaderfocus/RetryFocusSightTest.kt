package expo.modules.screenreaderfocus

import android.app.Activity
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
import org.junit.Assert.assertSame
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.util.ReflectionHelpers
import java.lang.ref.WeakReference

/** A page 400 tall, scrolled to 100: Currency, the dates with their Try again, All dates under them. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], shadows = [SheetTurnFocusTest.ShadowAppContext::class])
class RetryFocusSightTest {
  private val activity = Robolectric.buildActivity(Activity::class.java).setup().windowFocusChanged(true).get()
  private val modules = object : ModulesProvider {
    override fun getModulesMap() = emptyMap<Class<out Module>, String?>()
  }
  private val root = FrameLayout(activity).also(activity::setContentView)
  private val outside = stop(root, 450)
  private val scroll = object : ScrollView(activity) {
    // React Native lays the content out itself.
    override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) = Unit
  }.apply { isFocusable = false }
  private val content = FrameLayout(activity)
  private val dates = RetryFocusView(
    activity,
    AppContext(modules, ModuleRegistry(emptyList(), emptyList()), WeakReference(null)),
  ).apply {
    retryId = "retry"
    rowPrefix = "opens."
  }
  private val currency: View
  private val retry: View
  private val allDates: View

  init {
    root.addView(scroll, FrameLayout.LayoutParams(400, 400))
    scroll.addView(content, FrameLayout.LayoutParams(400, 1200))
    currency = stop(content, 120)
    content.addView(dates)
    retry = stop(dates, 0, "retry")
    allDates = stop(content, 300)
    layOut(datesHeight = 50, allDatesTop = 300)
  }

  @Before
  fun pressTryAgain() {
    ReflectionHelpers.setField(ReflectionHelpers.getField<Any>(root, "mAttachInfo"), "mInTouchMode", false)
    retry.requestFocus()
    scroll.scrollTo(0, 100)
    RetryFocusView.holdFrom(retry)
    dates.asked++
    dates.pending = true
    dates.removeView(retry)
    draw()
    assertSame(dates, root.findFocus())
  }

  @Test
  fun `rows that push the focused control out of sight scroll the page just enough to show it`() {
    allDates.requestFocus()
    answer(datesHeight = 450, allDatesTop = 700)

    assertSame(allDates, root.findFocus())
    assertEquals(340, scroll.scrollY)
  }

  @Test
  fun `a control left partly in sight is shown whole`() {
    allDates.requestFocus()
    answer(datesHeight = 230, allDatesTop = 480)

    assertEquals(120, scroll.scrollY)
  }

  @Test
  @Config(qualifiers = "xhdpi")
  fun `the focused control clears the tab bar`() {
    dates.bottomInset = 80f
    allDates.requestFocus()
    answer(datesHeight = 450, allDatesTop = 700)

    assertEquals(500, scroll.scrollY)
  }

  @Test
  @Config(qualifiers = "xhdpi")
  fun `the focused control clears the offline band`() {
    dates.topInset = 50f
    currency.requestFocus()
    answer(datesHeight = 450, allDatesTop = 700)

    assertEquals(20, scroll.scrollY)
  }

  @Test
  fun `a focused control still in sight leaves the page where it is`() {
    allDates.requestFocus()
    answer(datesHeight = 100, allDatesTop = 350)

    assertSame(allDates, root.findFocus())
    assertEquals(100, scroll.scrollY)
  }

  @Test
  fun `the control focused as the answer arrives is the one that counts`() {
    allDates.requestFocus()
    draw()
    currency.requestFocus()
    answer(datesHeight = 450, allDatesTop = 700)

    assertSame(currency, root.findFocus())
    assertEquals(100, scroll.scrollY)
  }

  @Test
  fun `the page waits for the answer`() {
    allDates.requestFocus()
    layOut(datesHeight = 450, allDatesTop = 700)
    draw()

    assertEquals(100, scroll.scrollY)
  }

  @Test
  fun `focus outside the page scrolls nothing`() {
    outside.requestFocus()
    answer(datesHeight = 450, allDatesTop = 700)

    assertSame(outside, root.findFocus())
    assertEquals(100, scroll.scrollY)
  }

  @Test
  fun `the page is left alone once the answer is in`() {
    allDates.requestFocus()
    answer(datesHeight = 450, allDatesTop = 700)
    scroll.scrollTo(0, 0)
    draw()

    assertEquals(0, scroll.scrollY)
  }

  @Test
  fun `a line leaving above the control takes back the scroll it added`() {
    allDates.requestFocus()
    answer(datesHeight = 450, allDatesTop = 700)
    layOut(datesHeight = 450, allDatesTop = 670)
    draw()

    assertEquals(310, scroll.scrollY)
  }

  @Test
  fun `a line arriving above the control keeps it whole`() {
    allDates.requestFocus()
    answer(datesHeight = 450, allDatesTop = 700)
    layOut(datesHeight = 450, allDatesTop = 730)
    draw()

    assertEquals(370, scroll.scrollY)
  }

  @Test
  fun `a line leaving never takes the page back past where it was`() {
    allDates.requestFocus()
    answer(datesHeight = 230, allDatesTop = 480)
    layOut(datesHeight = 230, allDatesTop = 450)
    draw()

    assertEquals(100, scroll.scrollY)
  }

  @Test
  fun `the offline band leaving gives its room back to the page`() {
    allDates.requestFocus()
    answer(datesHeight = 450, allDatesTop = 700)
    layOut(datesHeight = 450, allDatesTop = 700, pageHeight = 460)
    draw()

    assertEquals(280, scroll.scrollY)
  }

  @Test
  fun `a page scrolled since is left alone when a line leaves`() {
    allDates.requestFocus()
    answer(datesHeight = 450, allDatesTop = 700)
    scroll.scrollTo(0, 400)
    layOut(datesHeight = 450, allDatesTop = 670)
    draw()

    assertEquals(400, scroll.scrollY)
  }

  @Test
  fun `focus moved on since lets the page go`() {
    allDates.requestFocus()
    answer(datesHeight = 450, allDatesTop = 700)
    outside.requestFocus()
    layOut(datesHeight = 450, allDatesTop = 670)
    draw()

    assertEquals(340, scroll.scrollY)
  }

  private fun answer(datesHeight: Int, allDatesTop: Int) {
    layOut(datesHeight, allDatesTop)
    dates.pending = false
    draw()
  }

  /** Places each view itself, as React Native does. */
  private fun layOut(datesHeight: Int, allDatesTop: Int, pageHeight: Int = 400) {
    scroll.layout(0, 0, 400, pageHeight)
    content.layout(0, 0, 400, 1200)
    currency.layout(0, 120, 400, 160)
    dates.layout(0, 200, 400, 200 + datesHeight)
    allDates.layout(0, allDatesTop, 400, allDatesTop + 40)
  }

  private fun draw() {
    root.viewTreeObserver.dispatchOnPreDraw()
  }

  private fun stop(holder: ViewGroup, top: Int, id: String? = null) = View(activity).apply {
    setTag(R.id.view_tag_native_id, id)
    isFocusable = true
    holder.addView(this, FrameLayout.LayoutParams(400, 40))
    layout(0, top, 400, top + 40)
  }
}
