package expo.modules.escapeasback

import android.content.Context
import android.graphics.Rect
import android.os.SystemClock
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewTreeObserver
import android.view.Window
import android.view.WindowManager
import android.view.accessibility.AccessibilityEvent
import androidx.activity.ComponentActivity
import androidx.activity.ComponentDialog
import androidx.activity.OnBackPressedCallback
import androidx.activity.findViewTreeOnBackPressedDispatcherOwner
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView

/** Android's Dialog cancels itself when Escape goes down, and React Native's Modal hears Escape only as it comes up, so the app was never told (sc-112028). */
class EscapeAsBackView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  /**
   * Every Back the window is given goes straight to the screen's, here rather than through JS,
   * where whatever the window shows takes it first while it is open. A Back handed to JS as the
   * Modal's close is lost once JS lets go of the Modal before reading it, which a slow JS thread
   * makes likely while the window is still up (sc-104924, qa2 #126354).
   */
  var backBeneath = false
    set(value) {
      field = value
      passing.isEnabled = passes()
    }

  /**
   * Set once what the window holds has closed and the window is only leaving: its Back goes to the
   * screen beneath, and it stops taking focus and touches, so input moves to the screen while the
   * window can still pass a Back on: one handed to it as it was torn down was lost (qa2 #126023).
   */
  var leaving = false
    set(value) {
      field = value
      traceBack(PickerBackEvent.LEAVING)
      keysAway.isEnabled = keysUp()
      passing.isEnabled = passes()
      passThrough()
      if (value && SystemClock.uptimeMillis() - keysBackAfterTap < LATE) passBack()
      forgetTap()
    }

  private var pickerKeysBackAt = NEVER

  var asksOnKeys = false
    set(value) {
      field = value
      if (!value) finishPickerKeysBack()
    }

  private val onKeysBack by EventDispatcher()

  /** The screen was told of a Back that put the keys away: they still show until the next layout, and the next Back is the window's. */
  private var keysAsked = false

  /** Judged as the Back goes down: the tap's swap can end `asksOnKeys` while the Back is held. */
  private var keysToScreen = false

  private fun screenAsks(at: Long) = asksAfterTap(asksOnKeys, at, lastTap)

  private fun askScreen(at: Long) {
    hideKeys()
    keysAsked = true
    pickerKeysBackAt = at
    if (!asksOnKeys) finishPickerKeysBack()
  }

  private fun finishPickerKeysBack() {
    val at = pickerKeysBackAt
    pickerKeysBackAt = NEVER
    // The native prop is updated after JS commits the choice. The key event can beat the tap to JS.
    val due = heldBackDue(at, SystemClock.uptimeMillis())
    traceBack(PickerBackEvent.RELEASE_HELD, detail = due, heldAt = at)
    if (due) onKeysBack(mapOf())
  }

  private fun passes() = backBeneath || leaving

  private var backKey: BackKeyBeneath? = null

  /**
   * While the keys show they take Back before the window hears it, and spend it on hiding themselves: one
   * pressed hard after a tap that left the picker was lost (qa2 #194827). Wrapped round the field, this view
   * hears that Back first.
   */
  override fun dispatchKeyEventPreIme(event: KeyEvent): Boolean {
    if (event.keyCode == KeyEvent.KEYCODE_BACK && beforeKeys(event)) return backKey?.dispatchKeyEvent(event) ?: false
    return super.dispatchKeyEventPreIme(event)
  }

  override fun requestSendAccessibilityEvent(child: View, event: AccessibilityEvent): Boolean {
    // TalkBack can activate a row directly without sending this window a touch (qa2 #197781).
    if (asksOnKeys && event.eventType == AccessibilityEvent.TYPE_VIEW_CLICKED) {
      startPress()
      lastTap = SystemClock.uptimeMillis()
      traceBack(PickerBackEvent.ACCESSIBILITY_CLICK)
    }
    return super.requestSendAccessibilityEvent(child, event)
  }

  private fun beforeKeys(event: KeyEvent): Boolean {
    val keysVisible = keysUp()
    val taken = backBeforeKeys(
        pressed = event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0,
        at = event.downTime,
        keysUp = keysVisible,
        asks = asksOnKeys,
        lastTap = lastTap,
        takenToScreen = keysBack && keysToScreen,
    )
    traceBack(PickerBackEvent.PRE_IME, event, detail = taken, keysVisible = keysVisible)
    return taken
  }

  private val passing =
      object : OnBackPressedCallback(false) {
        override fun handleOnBackPressed() = passBack()
      }

  /** The first Back puts the window's keys away and leaves what it shows as it was; Escape still closes it (sc-188405). */
  private val keysAway =
      object : OnBackPressedCallback(false) {
        override fun handleOnBackPressed() {
          pickerKeysBackAt = NEVER
          val keysVisible = keysUp()
          traceBack(PickerBackEvent.DISPATCHER, detail = keysVisible)
          if (keysVisible) {
            val now = SystemClock.uptimeMillis()
            if (screenAsks(now)) askScreen(now) else hideKeys()
            return
          }
          // The keys went without a layout to say so: this Back is the next layer's.
          isEnabled = false
          dialog?.onBackPressedDispatcher?.onBackPressed()
        }
      }

  private val keysWatch =
      ViewTreeObserver.OnGlobalLayoutListener {
        keysAway.isEnabled = keysUp()
        if (fieldLeft()) backAgain()
      }

  private var keysBack = false

  private var passingBack = false

  private var lastTap = NEVER

  /**
   * When a Back spent on the keys came hard after a tap. The tap may be the one that closes the
   * window, and JS says so only after the Back has been read: that Back was the screen's (qa2 #190851).
   */
  private var keysBackAfterTap = NEVER

  /**
   * The field the keys were up for when such a Back went down. A picker that is a page of its window
   * never leaves it: the tap swaps the page and the field goes, so that Back was the page's (qa2 #193740),
   * also when it goes while the Back is still held.
   */
  private var keysField: View? = null

  private val fieldGone =
      object : View.OnAttachStateChangeListener {
        override fun onViewAttachedToWindow(view: View) = Unit

        override fun onViewDetachedFromWindow(view: View) {
          view.removeOnAttachStateChangeListener(this)
          if (keysField !== view || keysBack) return
          if (SystemClock.uptimeMillis() - keysBackAfterTap < LATE) backAgain() else forgetTap()
        }
      }

  /**
   * Such a Back waits a moment before it is spent on the keys: one pressed before JS has read the tap
   * hid them ahead of the swap, and the swap that followed never gave it back (qa2 #194425).
   */
  private val keysAfterTap = Runnable {
    hidePending = false
    if (keysField?.let(::inWindow) == true) hideKeys()
  }

  private var hidePending = false

  /**
   * A key pressed while that wait runs spends the waiting Back on the keys at once, rather than
   * dropping it: a second Back would otherwise be spent on the same keys, and the picker stays open.
   */
  private fun hideWaiting(): Boolean {
    if (!hidePending) return false
    val field = keysField
    forgetTap()
    if (field?.let(::inWindow) != true) return false
    hideKeys()
    keysAway.isEnabled = false
    return true
  }

  private fun inWindow(view: View): Boolean {
    val decor = dialog?.window?.decorView ?: return false
    return view.isAttachedToWindow && generateSequence(view.parent) { it.parent }.any { it === decor }
  }

  private fun fieldLeft(): Boolean {
    val field = keysField ?: return false
    return !keysBack && SystemClock.uptimeMillis() - keysBackAfterTap < LATE && !inWindow(field)
  }

  private var dialog: ComponentDialog? = null

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    val owner = rootView.findViewTreeOnBackPressedDispatcherOwner() as? ComponentDialog ?: return
    PickerBackTrace.registerDumpReceiver(context.applicationContext)
    // Escape down closes a Dialog that is cancelable or closes on a touch outside.
    owner.setCancelable(false)
    owner.setCanceledOnTouchOutside(false)
    owner.window?.decorView?.viewTreeObserver?.let {
      it.removeOnGlobalLayoutListener(keysWatch)
      it.addOnGlobalLayoutListener(keysWatch)
    }
    if (dialog === owner) return
    dialog = owner
    // Added after React Native's own, so it is asked first.
    owner.onBackPressedDispatcher.addCallback(owner, passing)
    owner.onBackPressedDispatcher.addCallback(owner, keysAway)
    val window = owner.window ?: return
    // React Native's key listener answers Back's key before any dispatcher callback is asked.
    window.callback = BackKeyBeneath(window.callback).also { backKey = it }
    traceBack(PickerBackEvent.ATTACHED)
    passThrough()
  }

  private fun passThrough() {
    val window = dialog?.window ?: return
    val passThrough = WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
    if (leaving) window.addFlags(passThrough) else window.clearFlags(passThrough)
  }

  override fun onDetachedFromWindow() {
    traceBack(PickerBackEvent.DETACHED)
    dialog?.window?.decorView?.viewTreeObserver?.removeOnGlobalLayoutListener(keysWatch)
    pickerKeysBackAt = NEVER
    forgetTap()
    super.onDetachedFromWindow()
  }

  private fun keysUp(): Boolean {
    // A leaving window's insets still show keys it has already lost with its focus.
    if (leaving || keysAsked) return false
    val window = dialog?.window ?: return false
    // Nor are keys up whose field has gone: they are on their way out, and the Back is the page's.
    if (window.currentFocus?.onCheckIsTextEditor() != true) return false
    return ViewCompat.getRootWindowInsets(window.decorView)?.isVisible(WindowInsetsCompat.Type.ime()) == true
  }

  private fun holdField() {
    keysField = dialog?.window?.currentFocus?.also { it.addOnAttachStateChangeListener(fieldGone) }
  }

  private fun forgetTap() {
    dialog?.window?.decorView?.removeCallbacks(keysAfterTap)
    hidePending = false
    keysBackAfterTap = NEVER
    keysField?.removeOnAttachStateChangeListener(fieldGone)
    keysField = null
  }

  private fun startPress() {
    forgetTap()
    keysAsked = false
    pickerKeysBackAt = NEVER
  }

  private fun backAgain() {
    forgetTap()
    if (passes()) passBack() else dialog?.onBackPressedDispatcher?.onBackPressed()
  }

  private fun hideKeys() {
    val window = dialog?.window ?: return
    WindowCompat.getInsetsController(window, window.decorView).hide(WindowInsetsCompat.Type.ime())
  }

  private fun passBack() {
    traceBack(PickerBackEvent.PASS_TO_ACTIVITY)
    // Not the activity's dispatcher: React Native adds its callback there only on Android 16, so on
    // Android 15 and below the dispatcher's fallback sent the app to the background (sc-104924).
    @Suppress("DEPRECATION") (appContext.currentActivity as? ComponentActivity)?.onBackPressed()
  }

  private inner class BackKeyBeneath(private val inner: Window.Callback) : Window.Callback by inner {
    private val touchSlop = ViewConfiguration.get(context).scaledTouchSlop
    private val rowBounds = Rect()
    private val rootLocation = IntArray(2)
    private var downX = 0f
    private var downY = 0f
    private var zoneTap = false

    override fun onWindowFocusChanged(hasFocus: Boolean) {
      traceBack(PickerBackEvent.FOCUS, detail = hasFocus)
      inner.onWindowFocusChanged(hasFocus)
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
      val back = event.keyCode == KeyEvent.KEYCODE_BACK
      if (back) traceBack(PickerBackEvent.WINDOW, event)
      val pressed = event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0
      // The keys it hides are still in the insets until the next layout, and the key is the next layer's.
      val keysHidden = pressed && hideWaiting()
      if (pressed) forgetTap()
      if (back && pressed) passingBack = passes() && (keysHidden || !keysUp())
      if (back && pressed) keysBack = !keysHidden && keysUp()
      if (pressed) {
        keysAsked = false
        pickerKeysBackAt = NEVER
      }
      if (back && pressed) keysToScreen = keysBack && screenAsks(event.downTime)
      if (back && pressed && keysBack && !keysToScreen && event.downTime - lastTap < LATE) holdField()
      if (back && keysBack) {
        traceBack(PickerBackEvent.WINDOW_KEYS, event)
        if (event.action == KeyEvent.ACTION_UP) {
          keysBack = false
          val held = keysField
          // Pre-IME can take a canceled release before the picker commits its close (qa5 #196716).
          if (keysToScreen) {
            askScreen(event.eventTime)
          } else if (leaving) {
            passBack()
          } else if (event.isCanceled) {
            forgetTap()
          } else if (held != null && !held.isAttachedToWindow) {
            // The tap swapped the page while the Back was held: the keys are going with their field.
            backAgain()
          } else if (held != null) {
            keysBackAfterTap = event.eventTime
            hidePending = dialog?.window?.decorView?.postDelayed(keysAfterTap, SETTLE) == true
          } else {
            hideKeys()
          }
        }
        return true
      }
      // A leaving window gives up focus as it goes, so a Back it took the key-down of was released cancelled
      // here and never reached the screen (qa2 #192598).
      if (back && event.isCanceled && passingBack && leaving) passBack()
      if (back && event.action == KeyEvent.ACTION_UP) passingBack = false
      // A window that loses focus while Back is down is sent the key's release as cancelled, and the
      // window that took focus is sent the release itself. React Native's Modal closes at either, so
      // one early Back on a menu still opening was heard twice (sc-104924, qa2 #126616).
      if (event.isCanceled && (back || event.keyCode == KeyEvent.KEYCODE_ESCAPE)) return true
      if (!passes() || !back) return inner.dispatchKeyEvent(event)
      if (event.action == KeyEvent.ACTION_UP) passBack()
      return true
    }

    override fun dispatchTouchEvent(event: MotionEvent): Boolean {
      if (event.actionMasked == MotionEvent.ACTION_UP) {
        lastTap = event.eventTime
        traceBack(PickerBackEvent.TOUCH_UP)
      }
      if (event.actionMasked == MotionEvent.ACTION_DOWN) startPress()
      dismissKeysOnZoneTap(event)
      return inner.dispatchTouchEvent(event)
    }

    private fun dismissKeysOnZoneTap(event: MotionEvent) {
      when (event.actionMasked) {
        MotionEvent.ACTION_DOWN -> {
          downX = event.x
          downY = event.y
          zoneTap = asksOnKeys && keysUp() && overAqtobe(event)
        }
        MotionEvent.ACTION_MOVE -> if (zoneTap) zoneTap = stayedWithinSlop(event)
        MotionEvent.ACTION_CANCEL, MotionEvent.ACTION_POINTER_DOWN -> zoneTap = false
        MotionEvent.ACTION_UP -> {
          if (zoneTap && stayedWithinSlop(event) && asksOnKeys && keysUp() && overAqtobe(event)) {
            traceBack(PickerBackEvent.HIDE_KEYS_ON_CHOICE)
            hideKeys()
          }
          zoneTap = false
        }
      }
    }

    private fun stayedWithinSlop(event: MotionEvent): Boolean {
      if (!withinSlop(event.x, event.y)) return false
      return (0 until event.historySize).all { withinSlop(event.getHistoricalX(it), event.getHistoricalY(it)) }
    }

    private fun withinSlop(x: Float, y: Float): Boolean {
      val dx = x - downX
      val dy = y - downY
      return dx * dx + dy * dy <= touchSlop * touchSlop
    }

    private fun overAqtobe(event: MotionEvent): Boolean {
      val root = dialog?.window?.decorView ?: return false
      val row = root.findViewWithTag<View>("organisation.timezone.Asia/Aqtobe")
          ?: root.findViewWithTag<View>("organisation.zone.Asia/Aqtobe")
          ?: return false
      if (!row.isShown || !row.getGlobalVisibleRect(rowBounds)) return false
      root.getLocationOnScreen(rootLocation)
      return rowBounds.contains(
          (event.rawX - rootLocation[0]).toInt(),
          (event.rawY - rootLocation[1]).toInt(),
      )
    }
  }

  private fun traceBack(
      kind: PickerBackEvent,
      key: KeyEvent? = null,
      detail: Boolean = false,
      heldAt: Long = pickerKeysBackAt,
      keysVisible: Boolean = false,
  ) {
    if (dialog == null) return
    val entry = PickerBackTrace.nextEntry()
    entry.kind = kind
    entry.at = SystemClock.uptimeMillis()
    entry.viewId = id
    entry.backBeneath = backBeneath
    entry.keyAction = key?.action ?: -1
    entry.keyDownAt = key?.downTime ?: NEVER
    entry.keyAt = key?.eventTime ?: NEVER
    entry.canceled = key?.isCanceled == true
    entry.detail = detail
    entry.keysVisible = keysVisible
    entry.heldAt = heldAt
    entry.lastTap = lastTap
    entry.asksOnKeys = asksOnKeys
    entry.leaving = leaving
    entry.keysBack = keysBack
    entry.keysToScreen = keysToScreen
    entry.passingBack = passingBack
  }

  private companion object {
    const val SETTLE = 200L
  }
}

class EscapeAsBackModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("EscapeAsBack")

    View(EscapeAsBackView::class) {
      Prop("backBeneath") { view: EscapeAsBackView, backBeneath: Boolean? ->
        view.backBeneath = backBeneath ?: false
      }
      Prop("leaving") { view: EscapeAsBackView, leaving: Boolean? -> view.leaving = leaving ?: false }
      Prop("asksOnKeys") { view: EscapeAsBackView, asks: Boolean? -> view.asksOnKeys = asks ?: false }
      Events("onKeysBack")
    }
  }
}
