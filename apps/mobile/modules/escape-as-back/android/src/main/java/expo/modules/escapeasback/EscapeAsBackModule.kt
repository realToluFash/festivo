package expo.modules.escapeasback

import android.content.Context
import android.graphics.Rect
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewGroup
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
import androidx.core.view.WindowInsetsAnimationCompat
import androidx.core.view.WindowInsetsCompat
import com.facebook.react.R
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.Promise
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
    if (shouldDeliverPickerBack(at, lastChoice.at, SystemClock.uptimeMillis())) onKeysBack(mapOf())
  }

  private fun passes() = backBeneath || leaving

  private var backKey: BackKeyBeneath? = null

  /**
   * While the keys show they take Back before the window hears it, and spend it on hiding themselves: one
   * pressed hard after a tap that left the picker was lost (qa2 #194827). Wrapped round the field, this view
   * hears that Back first.
   */
  override fun dispatchKeyEventPreIme(event: KeyEvent): Boolean {
    if (BackTiming.enabled && event.keyCode == KeyEvent.KEYCODE_BACK) {
      trace("picker_back_preime action=${event.action} input_ms=${event.eventTime}")
    }
    if (event.keyCode == KeyEvent.KEYCODE_BACK && beforeKeys(event)) return backKey?.dispatchKeyEvent(event) ?: false
    return super.dispatchKeyEventPreIme(event)
  }

  override fun requestSendAccessibilityEvent(child: View, event: AccessibilityEvent): Boolean {
    // TalkBack can activate a row directly without sending this window a touch (qa2 #197781).
    if (asksOnKeys && event.eventType == AccessibilityEvent.TYPE_VIEW_CLICKED) {
      startPress()
      lastChoice.forget()
      lastTap = SystemClock.uptimeMillis()
      // A double-tap clicks the row TalkBack has focused, with no touch for the window to hear.
      if (focusedChoice()) noteChoice(lastTap)
    }
    return super.requestSendAccessibilityEvent(child, event)
  }

  private fun beforeKeys(event: KeyEvent) =
      backBeforeKeys(
          pressed = event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0,
          at = event.downTime,
          keysUp = keysUp(),
          asks = asksOnKeys,
          lastTap = lastTap,
          takenToScreen = keysBack && keysToScreen,
      )

  private val passing =
      object : OnBackPressedCallback(false) {
        override fun handleOnBackPressed() {
          if (BackTiming.enabled) trace("picker_back_dispatch")
          passBackAfterChoice()
        }
      }

  /** The first Back puts the window's keys away and leaves what it shows as it was; Escape still closes it (sc-188405). */
  private val keysAway =
      object : OnBackPressedCallback(false) {
        override fun handleOnBackPressed() {
          if (BackTiming.enabled) trace("picker_keyboard_back_dispatch")
          pickerKeysBackAt = NEVER
          if (keysUp()) {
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

  var deferBackUntilDecorDetach = false

  private fun trace(event: String) {
    BackTiming.mark("window=${System.identityHashCode(this)} $event")
  }

  private val traceDecorDetach =
      object : View.OnAttachStateChangeListener {
        override fun onViewAttachedToWindow(view: View) = Unit

        override fun onViewDetachedFromWindow(view: View) {
          trace("decor_detached")
          backKey?.replayAfterDecorDetach()
          view.removeOnAttachStateChangeListener(this)
        }
      }

  override fun onWindowFocusChanged(hasWindowFocus: Boolean) {
    super.onWindowFocusChanged(hasWindowFocus)
    if (BackTiming.enabled) trace("window_focus focused=$hasWindowFocus")
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    val owner = rootView.findViewTreeOnBackPressedDispatcherOwner() as? ComponentDialog ?: return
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
    if (BackTiming.enabled) {
      window.decorView.addOnAttachStateChangeListener(traceDecorDetach)
      trace("picker_attached")
    }
    // React Native's key listener answers Back's key before any dispatcher callback is asked.
    window.callback = BackKeyBeneath(window.callback).also { backKey = it }
    passThrough()
  }

  private fun passThrough() {
    val window = dialog?.window ?: return
    val passThrough = WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
    if (!leaving) window.clearFlags(passThrough)
    else if (!swipe.pending(SystemClock.uptimeMillis())) window.addFlags(passThrough)
  }

  private val swipe = EdgeSwipe()

  private var swiping = false

  private fun startsSwipe(event: MotionEvent): Boolean {
    if (!swipeFollowsChoice(asksOnKeys, passes(), event.eventTime, lastChoice.at)) return false
    val decor = dialog?.window?.decorView ?: return false
    val edges = ViewCompat.getRootWindowInsets(decor)?.getInsets(WindowInsetsCompat.Type.systemGestures()) ?: return false
    return onSystemEdge(event.x, decor.width, edges.left, edges.right)
  }

  private fun followSwipe(event: MotionEvent) {
    val now = SystemClock.uptimeMillis()
    val wait =
        when (event.actionMasked) {
          MotionEvent.ACTION_DOWN -> LATE.also { swipe.started(now) }
          MotionEvent.ACTION_UP -> SETTLE.also { swipe.lifted(now) }
          else -> return
        }
    dialog?.window?.decorView?.postDelayed(::passThrough, wait)
  }

  private fun endSwipe() {
    swipe.ended()
    passThrough()
  }

  fun untilSwipeEnds(promise: Promise) {
    if (BackTiming.enabled) trace("close_requested swipe_pending=${swipe.pending(SystemClock.uptimeMillis())}")
    val wait =
        object : Runnable {
          override fun run() {
            if (isAttachedToWindow && swipe.pending(SystemClock.uptimeMillis())) postOnAnimation(this)
            else {
              if (BackTiming.enabled) trace("close_released attached=$isAttachedToWindow")
              promise.resolve(null)
            }
          }
        }
    wait.run()
  }

  override fun onDetachedFromWindow() {
    if (BackTiming.enabled) trace("picker_detached")
    dialog?.window?.decorView?.viewTreeObserver?.removeOnGlobalLayoutListener(keysWatch)
    finishKeysHide()
    imeAnimations.clear()
    swipe.ended()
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
    return imeVisible()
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

  private var keysHide: Promise? = null
  private var finishKeysHideAt = NEVER
  private val imeAnimations = mutableSetOf<WindowInsetsAnimationCompat>()

  init {
    ViewCompat.setWindowInsetsAnimationCallback(
        this,
        object : WindowInsetsAnimationCompat.Callback(
            WindowInsetsAnimationCompat.Callback.DISPATCH_MODE_CONTINUE_ON_SUBTREE,
        ) {
          override fun onPrepare(animation: WindowInsetsAnimationCompat) {
            if (animation.typeMask and WindowInsetsCompat.Type.ime() != 0) imeAnimations.add(animation)
          }

          override fun onProgress(
            insets: WindowInsetsCompat,
            runningAnimations: List<WindowInsetsAnimationCompat>,
          ) = insets

          override fun onEnd(animation: WindowInsetsAnimationCompat) {
            imeAnimations.remove(animation)
          }
        },
    )
  }

  private val watchKeysHide = object : Runnable {
    override fun run() {
      val now = SystemClock.uptimeMillis()
      if (readyToLeave(now) || now >= finishKeysHideAt) finishKeysHide()
      else postOnAnimation(this)
    }
  }

  private fun readyToLeave(now: Long) = keysAreHidden() && !swipe.pending(now)

  private fun keysAreHidden() = imeAnimations.isEmpty() && !imeVisible()

  private fun imeVisible(): Boolean {
    val decor = dialog?.window?.decorView ?: return false
    return ViewCompat.getRootWindowInsets(decor)?.isVisible(WindowInsetsCompat.Type.ime()) == true
  }

  fun hideKeysBeforeLeaving(promise: Promise) {
    lastChoice.accept()
    finishKeysHide()
    if (!isAttachedToWindow || readyToLeave(SystemClock.uptimeMillis())) {
      promise.resolve(null)
      return
    }
    // The hide loses its IME target if Country's dialog gives up focus first (qa2 #200309).
    keysHide = promise
    finishKeysHideAt = keysHideDeadline(lastChoice.at, SystemClock.uptimeMillis())
    hideKeys()
    watchKeysHide.run()
  }

  private fun finishKeysHide() {
    removeCallbacks(watchKeysHide)
    val promise = keysHide
    keysHide = null
    promise?.resolve(null)
  }

  private val choiceTap = ChoiceTap(ViewConfiguration.get(context).scaledTouchSlop.toFloat())

  private val bounds = Rect()

  private val rootAt = IntArray(2)

  private fun hideKeysOnChoice(event: MotionEvent) {
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> choiceTap.down(event.x, event.y, asksOnKeys && choiceAt(event), asksOnKeys)
      MotionEvent.ACTION_MOVE -> {
        for (i in 0 until event.historySize) choiceTap.moved(event.getHistoricalX(i), event.getHistoricalY(i))
        choiceTap.moved(event.x, event.y)
      }
      MotionEvent.ACTION_POINTER_DOWN, MotionEvent.ACTION_CANCEL -> choiceTap.drop()
      MotionEvent.ACTION_UP -> {
        lastChoice.forget()
        if (!choiceTap.up(event.x, event.y, asksOnKeys && choiceAt(event), asksOnKeys)) return
        noteChoice(event.eventTime)
      }
    }
  }

  private fun noteChoice(at: Long) {
    lastChoice.chose(at)
    if (keysUp()) hideKeys()
    if (BackTiming.enabled) trace("choice input_ms=$at")
  }

  private fun choiceAt(event: MotionEvent): Boolean {
    val root = dialog?.window?.decorView ?: return false
    root.getLocationOnScreen(rootAt)
    return choiceUnder(root, (event.rawX - rootAt[0]).toInt(), (event.rawY - rootAt[1]).toInt())
  }

  private fun choiceUnder(view: View, x: Int, y: Int): Boolean {
    if (!view.isShown || !view.getGlobalVisibleRect(bounds) || !bounds.contains(x, y)) return false
    if (isChoice(view)) return true
    return view is ViewGroup && (0 until view.childCount).any { choiceUnder(view.getChildAt(it), x, y) }
  }

  private fun focusedChoice(): Boolean {
    val root = dialog?.window?.decorView ?: return false
    val focused = accessibilityFocused(root) ?: return false
    return generateSequence(focused) { it.parent as? View }.takeWhile { it !== root }.any(::isChoice)
  }

  private fun accessibilityFocused(view: View): View? {
    if (view.isAccessibilityFocused) return view
    if (view !is ViewGroup) return null
    return (0 until view.childCount).firstNotNullOfOrNull { accessibilityFocused(view.getChildAt(it)) }
  }

  private fun isChoice(view: View) = view.isEnabled && view.getTag(R.id.view_tag_native_id) == PICKER_CHOICE

  private val lastChoice = LastChoice()

  /**
   * A Back right after a choice waits for JS to close the picker, then goes to the screen as one the keys
   * took would: passed on at once, it reached JS ahead of the tap and was spent closing the picker the tap
   * closed anyway, also with the keys already down (qa #200104).
   */
  private fun passBackAfterChoice() {
    val now = SystemClock.uptimeMillis()
    if (!lastChoice.holdsBack(asksOnKeys, now)) return passBack()
    pickerKeysBackAt = now
    dialog?.window?.decorView?.postDelayed({ choiceBackLate(now) }, LATE)
  }

  /**
   * A tap React Native never pressed, such as one that stops a flung list, leaves the picker open: the Back
   * goes on late rather than not at all.
   */
  private fun choiceBackLate(at: Long) {
    if (pickerKeysBackAt != at || !asksOnKeys || lastChoice.accepted) return
    pickerKeysBackAt = NEVER
    passBack()
  }

  private fun passBack() {
    // Not the activity's dispatcher: React Native adds its callback there only on Android 16, so on
    // Android 15 and below the dispatcher's fallback sent the app to the background (sc-104924).
    @Suppress("DEPRECATION") (appContext.currentActivity as? ComponentActivity)?.onBackPressed()
  }

  private inner class BackKeyBeneath(private val inner: Window.Callback) : Window.Callback by inner {
    private var heldDown: KeyEvent? = null
    private var heldUp: KeyEvent? = null

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
      if (deferBackUntilDecorDetach && holdBackForDetach(event)) return true
      return dispatchPickerKey(event)
    }

    private fun holdBackForDetach(event: KeyEvent): Boolean {
      if (event.keyCode != KeyEvent.KEYCODE_BACK) return false
      val down = heldDown
      if (down != null && event.downTime == down.downTime) {
        if (event.action == KeyEvent.ACTION_UP) {
          heldUp = KeyEvent(event)
          trace("compat_back_held action=up input_ms=${event.eventTime} canceled=${event.isCanceled}")
        }
        return true
      }
      if (down != null || event.action != KeyEvent.ACTION_DOWN || event.repeatCount != 0 ||
          lastChoice.at == NEVER || event.downTime < lastChoice.at) return false
      heldDown = KeyEvent(event)
      trace("compat_back_held action=down input_ms=${event.eventTime}")
      return true
    }

    fun replayAfterDecorDetach() {
      val down = heldDown ?: return
      val up = heldUp
      heldDown = null
      heldUp = null
      if (!lastChoice.accepted || up == null || up.isCanceled) {
        trace("compat_back_incomplete accepted=${lastChoice.accepted} missing_up=${up == null}")
        return
      }
      // The attach listener runs inside teardown, before the main thread returns from detaching.
      Handler(Looper.getMainLooper()).post {
        trace("compat_back_replay input_ms=${up.eventTime}")
        dispatchPickerKey(down)
        dispatchPickerKey(up)
      }
    }

    private fun dispatchPickerKey(event: KeyEvent): Boolean {
      val back = event.keyCode == KeyEvent.KEYCODE_BACK
      if (back && BackTiming.enabled) trace("picker_back_key action=${event.action} input_ms=${event.eventTime}")
      val pressed = event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0
      if (back && event.action == KeyEvent.ACTION_UP) endSwipe()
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
      if (event.action == KeyEvent.ACTION_UP) passBackAfterChoice()
      return true
    }

    override fun dispatchTouchEvent(event: MotionEvent): Boolean {
      if (event.actionMasked == MotionEvent.ACTION_DOWN) {
        startPress()
        swiping = startsSwipe(event)
      }
      if (swiping) {
        // React Native never hears a touch end once its page has gone, and then ignores the next press (qa #200840).
        followSwipe(event)
        return true
      }
      if (event.actionMasked == MotionEvent.ACTION_UP) lastTap = event.eventTime
      hideKeysOnChoice(event)
      return inner.dispatchTouchEvent(event)
    }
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
      Prop("deferBackUntilDecorDetach") { view: EscapeAsBackView, defer: Boolean? ->
        view.deferBackUntilDecorDetach = BackTiming.enabled && defer == true
      }
      Prop("asksOnKeys") { view: EscapeAsBackView, asks: Boolean? -> view.asksOnKeys = asks ?: false }
      Events("onKeysBack")
      AsyncFunction("hideKeysBeforeLeaving") { view: EscapeAsBackView, promise: Promise ->
        view.hideKeysBeforeLeaving(promise)
      }
      AsyncFunction("untilSwipeEnds") { view: EscapeAsBackView, promise: Promise ->
        view.untilSwipeEnds(promise)
      }
    }
  }
}
