package expo.modules.offlinebandguard

import android.annotation.SuppressLint
import android.content.Context
import android.hardware.SyncFence
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.MotionEvent
import android.view.SurfaceControl
import androidx.annotation.RequiresApi
import androidx.core.view.OneShotPreDrawListener
import com.facebook.react.uimanager.PointerEvents
import com.facebook.react.uimanager.ReactPointerEventsView
import com.facebook.react.uimanager.events.NativeGestureUtil
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import java.time.Duration
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

private const val GUARD_LOG_TAG = "OfflineBandGuard"
private val fenceExecutor = Executors.newCachedThreadPool()

class OfflineBandGuardView(context: Context, appContext: AppContext) :
  ExpoView(context, appContext), ReactPointerEventsView {
  var durationMillis = 0
  var countTaps = false
  private val onTouchHeld by EventDispatcher()
  private var timing: GuardDeadline? = null
  private val deadline: Long
    get() = timing?.releaseNanos ?: UNSET_GUARD_DEADLINE
  private val mainHandler = Handler(Looper.getMainLooper())
  private var timingLogged = false
  private val logTimingAtRelease = Runnable {
    if (System.nanoTime() < deadline) scheduleTimingLog() else logTiming()
  }
  private var holding = false

  override val pointerEvents: PointerEvents
    get() = guardPointerEventsAt(System.nanoTime(), deadline)

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    if (timing == null) {
      OneShotPreDrawListener.add(this) { observeClearFrame() }
    }
  }

  override fun onDetachedFromWindow() {
    mainHandler.removeCallbacks(logTimingAtRelease)
    logTiming()
    super.onDetachedFromWindow()
  }

  private fun observeClearFrame() {
    val drawTime = System.nanoTime()
    if (countTaps) {
      timing = guardDeadlineFrom(GuardTimingSource.DEMO, drawTime, durationMillis)
      return
    }

    timing = guardDeadlineFrom(GuardTimingSource.PRE_DRAW, drawTime, durationMillis)
    scheduleTimingLog()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && isHardwareAccelerated) {
      viewTreeObserver.registerFrameCommitCallback {
        updateTiming(GuardTimingSource.COMMIT, System.nanoTime())
      }
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.VANILLA_ICE_CREAM) {
        observePresentation(deadline)
      }
    }
  }

  private fun updateTiming(source: GuardTimingSource, signalNanos: Long) {
    if (timingLogged) return
    val current = timing ?: return
    val candidate = guardDeadlineFrom(source, signalNanos, durationMillis)
    val next = nextGuardDeadline(current, candidate, System.nanoTime())
    if (next == current) return
    timing = next
    scheduleTimingLog()
  }

  private fun scheduleTimingLog() {
    mainHandler.removeCallbacks(logTimingAtRelease)
    val remaining = (deadline - System.nanoTime()).coerceAtLeast(0L)
    mainHandler.postDelayed(logTimingAtRelease, TimeUnit.NANOSECONDS.toMillis(remaining) + 1)
  }

  private fun logTiming() {
    val selected = timing ?: return
    if (timingLogged || selected.source == GuardTimingSource.DEMO) return
    timingLogged = true
    Log.i(
      GUARD_LOG_TAG,
      "path=${selected.source.logName} offsetMs=${selected.offsetMillis} " +
        "signalNanos=${selected.signalNanos} deadlineNanos=${selected.releaseNanos} " +
        "released=${System.nanoTime() >= selected.releaseNanos}",
    )
  }

  @RequiresApi(Build.VERSION_CODES.VANILLA_ICE_CREAM)
  private fun observePresentation(fallbackDeadline: Long) {
    val surface = rootSurfaceControl ?: return
    SurfaceControl.Transaction().use { transaction ->
      transaction.addTransactionCompletedListener(fenceExecutor) { stats ->
        stats.presentFence.use fenceUse@{ fence ->
          if (fence.signalTime == SyncFence.SIGNAL_TIME_PENDING) {
            val remaining = fallbackDeadline - System.nanoTime()
            if (remaining <= 0L || !fence.await(Duration.ofNanos(remaining))) return@fenceUse
          }
          val presentedAt = fence.signalTime
          if (presentedAt == SyncFence.SIGNAL_TIME_INVALID ||
            presentedAt == SyncFence.SIGNAL_TIME_PENDING) return@fenceUse
          mainHandler.post { updateTiming(GuardTimingSource.FENCE, presentedAt) }
        }
      }
      surface.applyTransactionOnDraw(transaction)
    }
  }

  @SuppressLint("ClickableViewAccessibility")
  override fun onTouchEvent(event: MotionEvent): Boolean {
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        val downTime = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
          event.eventTimeNanos
        } else {
          TimeUnit.MILLISECONDS.toNanos(event.eventTime)
        }
        if (!shouldHoldDown(downTime, deadline)) return false
        holding = true
        // A down queued before expiry may reach React's hit test after expiry.
        NativeGestureUtil.notifyNativeGestureStarted(this, event)
        parent.requestDisallowInterceptTouchEvent(true)
        if (countTaps) onTouchHeld(emptyMap())
      }
      MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
        if (!holding) return false
        holding = false
        NativeGestureUtil.notifyNativeGestureEnded(this, event)
      }
      else -> if (!holding) return false
    }
    return true
  }
}

class OfflineBandGuardModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("OfflineBandGuard")
    Constant("hasRowsRecoveryView") { true }
    View(OfflineBandGuardView::class) {
      Events("onTouchHeld")
      Prop("durationMillis") { view: OfflineBandGuardView, durationMillis: Int ->
        view.durationMillis = durationMillis
      }
      Prop("countTaps") { view: OfflineBandGuardView, countTaps: Boolean ->
        view.countTaps = countTaps
      }
    }
    View(OfflineRowsRecoveryView::class) {
      Prop("offline") { view: OfflineRowsRecoveryView, offline: Boolean ->
        view.offline = offline
      }
    }
  }
}
