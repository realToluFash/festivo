package expo.modules.doorlink

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Bundle

private val DOOR_CODE = Regex("/d/[^/]{8}")

/** On Android 11 and earlier, opens a door code's link in the app and every other link it is given in the browser. */
class DoorLinkActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    intent.data?.let(::open)
    finish()
  }

  private fun open(link: Uri) {
    val view = Intent(Intent.ACTION_VIEW, link).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    val app = packageManager.getLaunchIntentForPackage(packageName)?.component
    if (app != null && DOOR_CODE.matches(link.path.orEmpty())) {
      startActivity(view.setComponent(app))
      return
    }

    // The link alone would come straight back here, so the browser is picked by a link with no host.
    view.selector = Intent(Intent.ACTION_VIEW, Uri.fromParts("http", "", null))
      .addCategory(Intent.CATEGORY_BROWSABLE)
    try {
      startActivity(view)
    } catch (_: ActivityNotFoundException) {
      // No browser on the device.
    }
  }
}
