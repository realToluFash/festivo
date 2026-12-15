package expo.modules.ticketprint

import android.content.Context
import android.os.Bundle
import android.os.CancellationSignal
import android.os.ParcelFileDescriptor
import android.print.PageRange
import android.print.PrintAttributes
import android.print.PrintDocumentAdapter
import android.print.PrintJob
import android.print.PrintManager
import android.webkit.WebView
import android.webkit.WebViewClient
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Android's print framework always shows its dialogue, so only print is offered here; pickPrinter and printTo answer as if nothing was chosen or reached. */
class TicketPrintModule : Module() {
  private var page: WebView? = null

  override fun definition() = ModuleDefinition {
    Name("TicketPrint")

    AsyncFunction("print") { pages: List<String>, widthMm: Double, jobName: String, promise: Promise ->
      val activity = appContext.currentActivity ?: return@AsyncFunction promise.resolve(false)
      val view = WebView(activity)
      page = view
      view.webViewClient = object : WebViewClient() {
        override fun onPageFinished(loaded: WebView, url: String?) {
          val manager = activity.getSystemService(Context.PRINT_SERVICE) as PrintManager
          var job: PrintJob? = null
          val adapter = Finishing(loaded.createPrintDocumentAdapter(jobName)) {
            page = null
            promise.resolve(job?.isCancelled == false)
          }
          job = manager.print(jobName, adapter, attributes(widthMm))
        }
      }
      view.loadDataWithBaseURL(null, oneDocument(pages), "text/html", "UTF-8", null)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("pickPrinter") { promise: Promise -> promise.resolve(null) }

    AsyncFunction("printTo") { _: String, _: String, _: Double, _: String, promise: Promise ->
      promise.resolve(false)
    }
  }

  /** Each ticket arrives as its own document with the same style; Android's WebView paginates them as one. */
  private fun oneDocument(pages: List<String>): String {
    val head = pages.firstOrNull()?.substringBefore("<body>") ?: return ""
    val bodies = pages.map { it.substringAfter("<body>").substringBefore("</body>") }
    val pageBreak = "<div style=\"break-after:page;page-break-after:always\"></div>"
    return head + "<body>" + bodies.joinToString(pageBreak) + "</body></html>"
  }

  private fun attributes(widthMm: Double): PrintAttributes {
    val mils = (widthMm / 25.4 * 1000).toInt()
    val media = PrintAttributes.MediaSize("roll_$mils", "${widthMm.toInt()} mm", mils, mils * 4)
    return PrintAttributes.Builder()
      .setMediaSize(media)
      .setColorMode(PrintAttributes.COLOR_MODE_MONOCHROME)
      .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
      .build()
  }
}

/** The framework says only that the dialogue closed; whether it was Print or Cancel is read from the job then. */
private class Finishing(
  private val inner: PrintDocumentAdapter,
  private val closed: () -> Unit,
) : PrintDocumentAdapter() {
  override fun onStart() = inner.onStart()

  override fun onLayout(
    old: PrintAttributes?,
    new: PrintAttributes,
    signal: CancellationSignal?,
    callback: LayoutResultCallback,
    extras: Bundle?,
  ) = inner.onLayout(old, new, signal, callback, extras)

  override fun onWrite(
    pages: Array<out PageRange>,
    destination: ParcelFileDescriptor,
    signal: CancellationSignal?,
    callback: WriteResultCallback,
  ) = inner.onWrite(pages, destination, signal, callback)

  override fun onFinish() {
    inner.onFinish()
    closed()
  }
}
