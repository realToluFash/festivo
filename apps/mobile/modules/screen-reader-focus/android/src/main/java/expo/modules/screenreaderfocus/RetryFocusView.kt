package expo.modules.screenreaderfocus

import android.content.Context
import android.graphics.Rect
import android.view.FocusFinder
import android.view.View
import android.view.ViewGroup
import android.view.ViewTreeObserver
import android.widget.ScrollView
import com.facebook.react.R
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView
import kotlin.math.roundToInt

/** Holds a keyboard's focus while a pressed Try again is away, then hands it to the answer. Android gives the focus of a removed view to the window's first control (sc-223664). Focus moved on meanwhile stays where it is, scrolled back into sight if the answer pushed it out (sc-225158). */
class RetryFocusView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  internal var retryId = ""
  internal var cardId = ""
  internal var rowPrefix = ""

  /** How far, in dp, the offline band and the tab bar reach over the page's scroll view. */
  internal var topInset = 0f
  internal var bottomInset = 0f
  internal var asked = 0
    set(value) {
      field = value
      invalidate()
    }
  internal var pending = false
    set(value) {
      field = value
      invalidate()
    }

  /** What `asked` was as the hold began: until it moves on, the Try again on screen is the one just pressed. */
  private var heldAt: Int? = null
  private var observer: ViewTreeObserver? = null
  private val beforeDraw = ViewTreeObserver.OnPreDrawListener {
    handOver()
    true
  }

  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    setMeasuredDimension(MeasureSpec.getSize(widthMeasureSpec), MeasureSpec.getSize(heightMeasureSpec))
  }

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) = Unit

  internal fun hold(retry: View) {
    if (!retry.isFocused || FocusKeeper.talkBackOn(context)) return
    isFocusable = true
    if (!requestFocus()) {
      isFocusable = false
      return
    }
    heldAt = asked
    stopWatching()
    observer = viewTreeObserver.also { it.addOnPreDrawListener(beforeDraw) }
  }

  override fun onFocusChanged(gainFocus: Boolean, direction: Int, previouslyFocusedRect: Rect?) {
    super.onFocusChanged(gainFocus, direction, previouslyFocusedRect)
    if (!gainFocus) isFocusable = false
  }

  override fun onDetachedFromWindow() {
    heldAt = null
    stopWatching()
    super.onDetachedFromWindow()
  }

  private fun handOver() {
    val since = heldAt ?: return
    if (pending || asked == since) return
    heldAt = null
    stopWatching()
    if (!isFocused) return keepFocusInSight()

    if (stops(this) { it == retryId }.any { it.requestFocus() }) return
    val card = generateSequence<Any>(this) { (it as? View)?.parent }
      .filterIsInstance<View>()
      .firstOrNull { it.nativeId() == cardId } ?: this
    if (stops(card) { it.startsWith(rowPrefix) }.any { it.requestFocus() }) return
    stopAfter(card)?.requestFocus(View.FOCUS_FORWARD)
  }

  private fun keepFocusInSight() {
    val page = generateSequence(parent) { it.parent }.firstNotNullOfOrNull { it as? ScrollView } ?: return
    val content = page.getChildAt(0) as? ViewGroup ?: return
    val focused = content.findFocus() ?: return
    val density = resources.displayMetrics.density
    val sight = Rect()
    focused.getDrawingRect(sight)
    content.offsetDescendantRectToMyCoords(focused, sight)
    sight.top -= (topInset * density).roundToInt()
    sight.bottom += (bottomInset * density).roundToInt()
    page.requestChildRectangleOnScreen(content, sight, true)
  }

  private fun stops(holder: View, named: (String) -> Boolean): List<View> =
    buildList { addStops(holder) { view -> view.isFocusable && view.nativeId()?.let(named) == true } }

  private fun stopAfter(card: View): View? {
    val window = rootView as? ViewGroup ?: return null
    val passed = mutableSetOf<View>(this)
    var next: View? = this
    do {
      next = FocusFinder.getInstance().findNextFocus(window, next, View.FOCUS_FORWARD) ?: return null
      if (!passed.add(next)) return null
    } while (next.isWithin(card))
    return next
  }

  private fun stopWatching() {
    observer?.takeIf { it.isAlive }?.removeOnPreDrawListener(beforeDraw)
    observer = null
  }

  internal companion object {
    fun holdFrom(retry: View) {
      generateSequence(retry.parent) { it.parent }.firstNotNullOfOrNull { it as? RetryFocusView }?.hold(retry)
    }
  }
}

private fun View.nativeId() = getTag(R.id.view_tag_native_id) as? String
