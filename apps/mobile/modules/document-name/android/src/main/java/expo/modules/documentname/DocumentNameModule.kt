package expo.modules.documentname

import android.net.Uri
import android.provider.OpenableColumns
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** The name the person saw in the picker: a content:// document's own path ends in an id such as `document:48`. */
class DocumentNameModule : Module() {
  private val resolver
    get() = (appContext.reactContext ?: throw Exceptions.ReactContextLost()).contentResolver

  override fun definition() = ModuleDefinition {
    Name("DocumentName")

    Function("of") { uri: String ->
      resolver.query(Uri.parse(uri), arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { row ->
        if (row.moveToFirst() && !row.isNull(0)) row.getString(0) else null
      }
    }
  }
}
