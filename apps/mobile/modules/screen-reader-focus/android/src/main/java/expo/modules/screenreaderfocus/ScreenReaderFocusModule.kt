package expo.modules.screenreaderfocus

import android.app.Activity
import android.content.ComponentCallbacks
import android.content.Context
import android.content.res.Configuration
import android.os.Build
import android.os.SystemClock
import android.view.View
import android.view.ViewTreeObserver
import android.view.accessibility.AccessibilityNodeInfo
import android.view.inspector.WindowInspector
import android.widget.EditText
import com.facebook.react.bridge.ReactContext
import com.facebook.react.bridge.UIManager
import com.facebook.react.common.annotations.UnstableReactNativeAPI
import com.facebook.react.uimanager.UIManagerHelper
import com.facebook.react.uimanager.common.UIManagerType
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.lang.ref.WeakReference

/** React Native moves TalkBack's focus but never reads where it is. */
@OptIn(UnstableReactNativeAPI::class)
class ScreenReaderFocusModule : Module() {
  private val keeper = FocusKeeper()
  private val listFocus = ListFocusHandoff()
  private val arrivalGuard = ArrivalFocusGuard { appContext.currentActivity?.window }
  private val countdownFocus = CountdownFocusHandoff(arrivalGuard)
  private val dockedPanelFocus = DockedPanelFocus()
  private var uiManager: UIManager? = null
  private var application: Context? = null
  private var fontScale = Float.NaN
  private var paused = false
  private var scaledUnderShade = false
  private var returnChecksUntil = 0L

  private val changes = object : ComponentCallbacks {
    override fun onConfigurationChanged(newConfig: Configuration) {
      if (newConfig.fontScale == fontScale) return
      fontScale = newConfig.fontScale
      val activity = appContext.currentActivity ?: return
      if (!activity.hasWindowFocus()) {
        scaledUnderShade = !paused && !underOwnWindow(activity)
        return
      }
      if (SystemClock.uptimeMillis() >= returnChecksUntil) keeper.keep(activity)
      keeper.restoreSoon(activity)
    }

    override fun onLowMemory() = Unit
  }

  /**
   * The notification shade takes TalkBack's focus before the app pauses, if it pauses at all.
   * Our own sheets take and give back window focus too, so focus is restored only after a size change.
   */
  private val windowFocus = ViewTreeObserver.OnWindowFocusChangeListener { hasFocus ->
    val activity = appContext.currentActivity ?: return@OnWindowFocusChangeListener
    if (!hasFocus) {
      dockedPanelFocus.cancel()
      if (!paused) keeper.keep(activity)
    } else if (scaledUnderShade) {
      scaledUnderShade = false
      returnChecksUntil = SystemClock.uptimeMillis() + FocusKeeper.LAST_CHECK
      keeper.restoreSoon(activity)
    }
  }
  private var watched = WeakReference<View>(null)

  /** A sheet of ours keeps its own focus when it closes, so a size change made under it marks nothing. */
  private fun underOwnWindow(activity: Activity): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return false
    val decor = activity.window?.decorView
    return WindowInspector.getGlobalWindowViews().any { it !== decor && it.isAttachedToWindow && it.isShown }
  }

  private fun watchWindow() {
    val decor = appContext.currentActivity?.window?.decorView ?: return
    if (watched.get() === decor) return
    unwatchWindow()
    decor.viewTreeObserver.addOnWindowFocusChangeListener(windowFocus)
    watched = WeakReference(decor)
  }

  private fun unwatchWindow() {
    watched.get()?.viewTreeObserver?.takeIf { it.isAlive }?.removeOnWindowFocusChangeListener(windowFocus)
    watched = WeakReference(null)
  }

  private fun watchMounts(): Boolean {
    if (uiManager != null) return true
    val context = appContext.reactContext as? ReactContext ?: return false
    val manager = UIManagerHelper.getUIManager(context, UIManagerType.FABRIC) ?: return false
    manager.addUIManagerEventListener(listFocus)
    manager.addUIManagerEventListener(countdownFocus.listener)
    uiManager = manager
    return true
  }

  override fun definition() = ModuleDefinition {
    Name("ScreenReaderFocus")

    Constant("hasTabCycleView") { true }
    Constant("hasSheetTurnFocusView") { true }
    Constant("hasHeaderExitView") { true }
    Constant("hasUnofferedFocusView") { true }
    Constant("hasWrittenOrderView") { true }
    Constant("hasRetryFocusView") { true }

    View(TabCycleView::class) {
      Prop("cycle") { view: TabCycleView, ids: List<String>? ->
        view.cycle = ids?.let { (page, bar) -> TabCycle(page, bar, ids.getOrNull(2)) }
      }
      Prop("dockedPanelOpener") { view: TabCycleView, enabled: Boolean ->
        view.dockedPanelFocus = dockedPanelFocus.takeIf { enabled }
      }
    }

    View(HeaderExitView::class) {}

    View(WrittenOrderView::class) {}

    View(RetryFocusView::class) {
      Prop("asked") { view: RetryFocusView, asked: Int -> view.asked = asked }
      Prop("pending") { view: RetryFocusView, pending: Boolean -> view.pending = pending }
      Prop("retryId") { view: RetryFocusView, id: String -> view.retryId = id }
      Prop("cardId") { view: RetryFocusView, id: String -> view.cardId = id }
      Prop("rowPrefix") { view: RetryFocusView, prefix: String -> view.rowPrefix = prefix }
      Prop("topInset") { view: RetryFocusView, inset: Float -> view.topInset = inset }
      Prop("bottomInset") { view: RetryFocusView, inset: Float -> view.bottomInset = inset }
    }

    View(UnofferedFocusView::class) {
      Prop("headId") { view: UnofferedFocusView, id: String? -> view.headId = id }
    }

    View(SheetTurnFocusView::class) {
      Prop("headingId") { view: SheetTurnFocusView, id: String -> view.headingId = id }
      Prop("landscape") { view: SheetTurnFocusView, landscape: Boolean -> view.landscape = landscape }
      Prop("watching") { view: SheetTurnFocusView, watching: Boolean -> view.watching = watching }
    }

    OnCreate {
      val context = appContext.reactContext?.applicationContext ?: return@OnCreate
      application = context
      fontScale = context.resources.configuration.fontScale
      context.registerComponentCallbacks(changes)
      watchWindow()
    }

    OnDestroy {
      application?.unregisterComponentCallbacks(changes)
      application = null
      unwatchWindow()
      keeper.stop()
      arrivalGuard.cancel()
      dockedPanelFocus.cancel()
      uiManager?.removeUIManagerEventListener(listFocus)
      uiManager?.removeUIManagerEventListener(countdownFocus.listener)
      uiManager = null
    }

    OnActivityEntersBackground {
      paused = true
      val activity = appContext.currentActivity
      if (activity?.hasWindowFocus() == true) keeper.keep(activity)
    }

    OnActivityEntersForeground {
      paused = false
      scaledUnderShade = false
      watchWindow()
      returnChecksUntil = SystemClock.uptimeMillis() + FocusKeeper.LAST_CHECK
      keeper.restoreSoon(appContext.currentActivity)
    }

    AsyncFunction("focus") { viewTag: Int ->
      val view = appContext.findView<View>(viewTag) ?: return@AsyncFunction false
      if (!view.hasWindowFocus() || !view.isShown) return@AsyncFunction false
      FocusKeeper.focusedIn(view) != null ||
        view.performAccessibilityAction(AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS, null)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("keepFocusFrom") { viewTag: Int, strayId: String ->
      appContext.findView<View>(viewTag)?.let { arrivalGuard.keep(it, strayId) }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("keepFieldFocusFrom") { viewTag: Int, strayId: String ->
      appContext.findView<View>(viewTag)?.let { arrivalGuard.keepField(it, strayId) }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("holds") { viewTag: Int ->
      val view = appContext.findView<View>(viewTag) ?: return@AsyncFunction false
      FocusKeeper.focusedIn(view) != null
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("watchFocusHandoff") { tag: Int, key: String, stops: List<String>, waitForArrival: Boolean? ->
      val root = appContext.findView<View>(tag)?.rootView ?: return@AsyncFunction
      if (stops.size == 2 && watchMounts()) countdownFocus.watch(root, key, stops[0], stops[1], waitForArrival == true)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("arriveFocusHandoff") { key: String ->
      countdownFocus.arrive(key)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("stopFocusHandoff") { key: String ->
      countdownFocus.stop(key)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("watchListFocus") { tag: Int, sectionIds: List<String>, rowPrefix: String, titleId: String ->
      if (watchMounts()) listFocus.watch(tag, sectionIds, rowPrefix, titleId)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("unwatchListFocus") { tag: Int ->
      listFocus.unwatch(tag)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("setInputNextFocusForward") { viewTag: Int, nextTag: Int ->
      val input = appContext.findView<View>(viewTag) as? EditText ?: return@AsyncFunction false
      input.nextFocusForwardId = nextTag
      true
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("holdRetryFocus") { retryTag: Int ->
      appContext.findView<View>(retryTag)?.let(RetryFocusView::holdFrom)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("claimDockedPanelFocus") { openerTag: Int ->
      dockedPanelFocus.claim(openerTag)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("finishDockedPanelFocus") { openerTag: Int, stops: List<Int>, promise: Promise ->
      dockedPanelFocus.finish(openerTag, stops) { promise.resolve(it) }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("cancelDockedPanelFocus") { openerTag: Int ->
      dockedPanelFocus.cancel(openerTag)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("discardUnclaimedDockedPanelFocus") { openerTag: Int? ->
      dockedPanelFocus.discardUnclaimed(openerTag)
    }.runOnQueue(Queues.MAIN)
  }
}
