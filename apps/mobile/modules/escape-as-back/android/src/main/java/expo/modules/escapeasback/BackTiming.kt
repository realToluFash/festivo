package expo.modules.escapeasback

import android.os.SystemClock
import android.util.Log

object BackTiming {
  val enabled = BuildConfig.BACK_TIMING

  fun mark(event: String) {
    if (enabled) Log.i("SoirelyBackTiming", "uptime_ms=${SystemClock.uptimeMillis()} event=$event")
  }
}
