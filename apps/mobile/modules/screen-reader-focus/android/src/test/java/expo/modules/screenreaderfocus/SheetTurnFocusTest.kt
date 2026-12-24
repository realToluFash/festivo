package expo.modules.screenreaderfocus

import android.app.Activity
import android.content.Context
import android.content.res.Configuration
import android.content.res.Configuration.ORIENTATION_LANDSCAPE
import android.content.res.Configuration.ORIENTATION_PORTRAIT
import android.graphics.Rect
import android.os.Bundle
import android.os.Looper
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityManager
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.FrameLayout
import com.facebook.react.R
import expo.modules.core.ModuleRegistry
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.ModulesProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.Implementation
import org.robolectric.annotation.Implements
import java.lang.ref.WeakReference
import java.time.Duration

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "port", shadows = [SheetTurnFocusTest.ShadowAppContext::class])
class SheetTurnFocusTest {
  private val context = RuntimeEnvironment.getApplication()
  private val modal = FrameLayout(context)
  private val sheet = FrameLayout(context).also { modal.addView(it) }

  @Test
  fun `the late landscape prop requests another draw and restores the saved stop`() = withTurnView {
    turnTo(ORIENTATION_LANDSCAPE)
    focus(null)
    draw()
    finishFrame()
    assertNoRestore()

    shadowOf(view).clearWasInvalidated()
    view.landscape = true
    assertTrue(shadowOf(view).wasInvalidated())
    draw()
    finishFrame()
    assertRestoredSpanish()
  }

  @Test
  fun `focus events before and after the settled draw preserve the saved stop`() = withTurnView {
    turnTo(ORIENTATION_LANDSCAPE)
    focus(french)
    view.landscape = true
    draw()
    focus(heading)
    finishFrame()
    assertRestoredSpanish()
  }

  @Test
  fun `a second turn before restore keeps the stop from the first turn`() = withTurnView {
    turnTo(ORIENTATION_LANDSCAPE)
    focus(french)
    view.landscape = true
    draw()

    turnTo(ORIENTATION_PORTRAIT)
    finishFrame()
    assertNoRestore()
    view.landscape = false
    draw()
    finishFrame()
    assertRestoredSpanish()
  }

  @Test
  fun `closing the sheet cancels a posted restore`() = withTurnView {
    postLandscapeRestore()
    view.watching = false
    finishFrame()
    assertNoRestore()
  }

  @Test
  fun `user input cancels a posted restore`() = withTurnView {
    postLandscapeRestore()
    view.dispatchKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_TAB))
    focus(french)
    finishFrame()
    assertNoRestore()
    assertTrue(french.focused)
  }

  @Test
  fun `a turn with TalkBack off moves no focus`() = withTurnView {
    shadowOf(view.context.getSystemService(AccessibilityManager::class.java)!!)
      .setTouchExplorationEnabled(false)
    postLandscapeRestore()
    finishFrame()
    assertNoRestore()
  }

  @Test
  fun `the heading takes focus back once when TalkBack moves on by itself`() = withTurnView {
    fallBackToHeading()
    focus(french)
    finishFrame()
    assertEquals(2, heading.actions.size)

    focus(heading)
    focus(french)
    finishFrame()
    assertEquals(2, heading.actions.size)
  }

  @Test
  fun `a move after the hold keeps its place`() = withTurnView {
    fallBackToHeading()
    shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(300))
    focus(french)
    finishFrame()
    assertEquals(1, heading.actions.size)
  }

  @Test
  fun `user input ends the hold on the heading`() = withTurnView {
    fallBackToHeading()
    view.dispatchKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_TAB))
    focus(french)
    finishFrame()
    assertEquals(1, heading.actions.size)
  }

  @Test
  fun `closing the sheet cancels the return to the heading`() = withTurnView {
    fallBackToHeading()
    focus(french)
    view.watching = false
    finishFrame()
    assertEquals(1, heading.actions.size)
  }

  @Test
  fun `a turn while TalkBack has strayed goes back to the heading`() = withTurnView {
    fallBackToHeading()
    focus(french)
    turnTo(ORIENTATION_PORTRAIT)
    view.landscape = false
    draw()
    finishFrame()
    assertEquals(2, heading.actions.size)
    assertEquals(emptyList<Int>(), french.actions)
  }

  @Test
  fun `a restored stop is not held`() = withTurnView {
    postLandscapeRestore()
    finishFrame()
    focus(spanish)
    focus(french)
    finishFrame()
    assertRestoredSpanish()
  }

  @Test
  fun `an Android layout pass keeps the list where React Native put it`() = withTurnView {
    val exactly = { size: Int -> View.MeasureSpec.makeMeasureSpec(size, View.MeasureSpec.EXACTLY) }
    fun place(child: View, top: Int, bottom: Int) {
      child.measure(exactly(400), exactly(bottom - top))
      child.layout(0, top, 400, bottom)
    }
    view.measure(exactly(400), exactly(500))
    view.layout(0, 0, 400, 500)
    place(heading, 0, 100)
    place(spanish, 100, 300)
    place(french, 300, 500)

    view.requestLayout()
    view.measure(exactly(400), exactly(500))
    view.layout(0, 0, 400, 500)

    assertEquals(Rect(0, 0, 400, 100), boundsOf(heading))
    assertEquals(Rect(0, 100, 400, 300), boundsOf(spanish))
    assertEquals(Rect(0, 300, 400, 500), boundsOf(french))
  }

  @Test
  fun `focus returns to the replacement with the same ID without choosing it`() {
    val title = stop("title", "Language")
    val selected = stop("en", "English")
    val moved = stop("es", "Español")

    assertEquals("es", restoreSheetFocus(sheet, "es", "title"))
    assertEquals(listOf(AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS), moved.actions)
    assertEquals(emptyList<Int>(), selected.actions)
    assertEquals(emptyList<Int>(), title.actions)
  }

  @Test
  fun `the localized heading takes focus when the subtitle remains mounted but empty`() {
    val title = stop("title", "Langue")
    val line = stop("line", "")

    assertEquals("title", restoreSheetFocus(sheet, "line", "title"))
    assertEquals(listOf(AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS), title.actions)
    assertEquals(emptyList<Int>(), line.actions)
  }

  @Test
  fun `focus falls back to the heading when the previous stop refuses focus`() {
    val title = stop("title", "Language")
    val done = stop("done", "Done", acceptsFocus = false)

    assertEquals("title", restoreSheetFocus(sheet, "done", "title"))
    assertEquals(listOf(AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS), done.actions)
    assertEquals(listOf(AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS), title.actions)
  }

  @Test
  fun `a stop outside the sheet is never restored`() {
    stop("title", "Language")
    val backdrop = stop("backdrop", "Done", parent = modal)

    assertEquals("title", restoreSheetFocus(sheet, "backdrop", "title"))
    assertEquals(emptyList<Int>(), backdrop.actions)
  }

  @Test
  fun `the same focused heading is not announced again`() {
    val title = stop("title", "Langue", focused = true)

    assertEquals("title", restoreSheetFocus(sheet, "title", "title"))
    assertEquals(emptyList<Int>(), title.actions)
  }

  private fun boundsOf(view: View) = Rect(view.left, view.top, view.right, view.bottom)

  private fun withTurnView(check: TurnWindow.() -> Unit) {
    Robolectric.buildActivity(Activity::class.java).setup().use { controller ->
      val window = TurnWindow(controller.get())
      controller.windowFocusChanged(true)
      assertTrue(window.view.isAttachedToWindow)
      assertTrue(window.view.hasWindowFocus())
      window.focus(window.spanish)
      window.check()
    }
  }

  private inner class TurnWindow(activity: Activity) {
    val view = SheetTurnFocusView(
      activity,
      AppContext(object : ModulesProvider {
        override fun getModulesMap() = emptyMap<Class<out expo.modules.kotlin.modules.Module>, String?>()
      }, ModuleRegistry(emptyList(), emptyList()), WeakReference(null)),
    ).apply { headingId = "title" }
    val heading = stop("title", "Language", parent = view)
    val spanish = stop("es", "Español", parent = view)
    val french = stop("fr", "Français", parent = view)
    private val stops = listOf(heading, spanish, french)

    init {
      shadowOf(activity.getSystemService(AccessibilityManager::class.java)!!).apply {
        setEnabled(true)
        setTouchExplorationEnabled(true)
      }
      activity.setContentView(view)
      view.watching = true
    }

    fun focus(stop: Stop?) {
      val previous = stops.firstOrNull { it.focused }
      for (item in stops) item.focused = item === stop
      if (stop != null) {
        view.requestSendAccessibilityEvent(
          stop, AccessibilityEvent(AccessibilityEvent.TYPE_VIEW_ACCESSIBILITY_FOCUSED),
        )
      } else if (previous != null) {
        view.requestSendAccessibilityEvent(
          previous, AccessibilityEvent(AccessibilityEvent.TYPE_VIEW_ACCESSIBILITY_FOCUS_CLEARED),
        )
      }
    }

    @Suppress("DEPRECATION")
    fun turnTo(orientation: Int) {
      val resources = view.resources
      val configuration = Configuration(resources.configuration).apply { this.orientation = orientation }
      // RuntimeEnvironment.setQualifiers drains the looper before the view gets the new configuration.
      resources.updateConfiguration(configuration, resources.displayMetrics)
      view.dispatchConfigurationChanged(configuration)
    }

    fun postLandscapeRestore() {
      turnTo(ORIENTATION_LANDSCAPE)
      focus(null)
      view.landscape = true
      draw()
    }

    fun fallBackToHeading() {
      turnTo(ORIENTATION_LANDSCAPE)
      focus(null)
      view.removeView(spanish)
      view.landscape = true
      draw()
      finishFrame()
      assertEquals(listOf(AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS), heading.actions)
      focus(heading)
    }

    fun draw() {
      view.viewTreeObserver.dispatchOnPreDraw()
    }

    fun finishFrame() {
      shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(100))
    }

    fun assertRestoredSpanish() {
      assertEquals(listOf(AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS), spanish.actions)
      assertEquals(emptyList<Int>(), heading.actions)
      assertEquals(emptyList<Int>(), french.actions)
    }

    fun assertNoRestore() {
      assertTrue(stops.all { it.actions.isEmpty() })
    }
  }

  private fun stop(
    id: String,
    words: String,
    focused: Boolean = false,
    acceptsFocus: Boolean = true,
    parent: ViewGroup = sheet,
  ): Stop = Stop(parent.context, words, focused, acceptsFocus).also {
    it.setTag(R.id.view_tag_native_id, id)
    parent.addView(it)
  }

  private inner class Stop(
    context: Context,
    private val words: String,
    var focused: Boolean,
    private val acceptsFocus: Boolean,
  ) : View(context) {
    val actions = mutableListOf<Int>()

    override fun isShown() = true

    override fun createAccessibilityNodeInfo(): AccessibilityNodeInfo =
      AccessibilityNodeInfo().apply {
        text = words
        isAccessibilityFocused = focused
      }

    override fun performAccessibilityAction(action: Int, arguments: Bundle?): Boolean {
      actions.add(action)
      return acceptsFocus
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
