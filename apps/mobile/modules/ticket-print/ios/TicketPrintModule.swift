import ExpoModulesCore
import UIKit

/// AirPrint for the Pass: the print dialogue by hand, the printer picker once, and printing to that printer with no dialogue.
public class TicketPrintModule: Module {
  private var roll: Roll?

  public func definition() -> ModuleDefinition {
    Name("TicketPrint")

    AsyncFunction("print") { (pages: [String], widthMm: Double, jobName: String, promise: Promise) in
      let controller = self.controller(widthMm: widthMm, jobName: jobName)
      controller.printingItems = pages.map { Self.pdf(html: $0, widthMm: widthMm) }
      let done: UIPrintInteractionController.CompletionHandler = { _, completed, _ in
        self.roll = nil
        promise.resolve(completed)
      }
      if UIDevice.current.userInterfaceIdiom == .pad, let view = self.presenter()?.view {
        let at = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
        controller.present(from: at, in: view, animated: true, completionHandler: done)
      } else {
        controller.present(animated: true, completionHandler: done)
      }
    }.runOnQueue(.main)

    AsyncFunction("pickPrinter") { (promise: Promise) in
      let picker = UIPrinterPickerController(initiallySelectedPrinter: nil)
      let done: UIPrinterPickerController.CompletionHandler = { picker, chosen, _ in
        guard chosen, let printer = picker.selectedPrinter else {
          promise.resolve(nil)
          return
        }
        promise.resolve(["url": printer.url.absoluteString, "name": printer.displayName])
      }
      if UIDevice.current.userInterfaceIdiom == .pad, let view = self.presenter()?.view {
        let at = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
        picker.present(from: at, in: view, animated: true, completionHandler: done)
      } else {
        picker.present(animated: true, completionHandler: done)
      }
    }.runOnQueue(.main)

    AsyncFunction("askNetwork") { (url: String, promise: Promise) in
      guard let address = URL(string: url) else {
        promise.resolve("unknown")
        return
      }
      PrinterProbe.access(address) { access in promise.resolve(String(describing: access)) }
    }

    AsyncFunction("printTo") {
      (url: String, html: String, widthMm: Double, jobName: String, promise: Promise) in
      guard let address = URL(string: url) else {
        promise.resolve(false)
        return
      }
      let printer = UIPrinter(url: address)
      PrinterProbe.ask(address) { before in
        DispatchQueue.main.async {
          guard before == .accepting else {
            promise.resolve(false)
            return
          }
          let controller = self.controller(widthMm: widthMm, jobName: jobName)
          controller.printFormatter = UIMarkupTextPrintFormatter(markupText: html)
          controller.print(to: printer) { _, completed, error in
            self.roll = nil
            guard completed, error == nil else {
              promise.resolve(false)
              return
            }
            // A busy roll printer may answer slowly or not at all mid-job: only a stopped one reads failed.
            PrinterProbe.ask(address) { after in promise.resolve(after != .refusing) }
          }
        }
      }
    }.runOnQueue(.main)
  }

  private func presenter() -> UIViewController? {
    appContext?.utilities?.currentViewController()
  }

  private func controller(widthMm: Double, jobName: String) -> UIPrintInteractionController {
    let controller = UIPrintInteractionController.shared
    controller.printFormatter = nil
    controller.printingItems = nil
    let info = UIPrintInfo.printInfo()
    info.outputType = .grayscale
    info.jobName = jobName
    controller.printInfo = info
    let roll = Roll(widthMm: widthMm)
    self.roll = roll
    controller.delegate = roll
    return controller
  }

  /// One ticket laid out on its own, at the roll's width: WebKit hangs or crashes paginating several tickets in one formatter.
  private static func pdf(html: String, widthMm: Double) -> Data {
    let page = CGRect(origin: .zero, size: Roll.paper(widthMm: widthMm))
    let renderer = UIPrintPageRenderer()
    renderer.addPrintFormatter(UIMarkupTextPrintFormatter(markupText: html), startingAtPageAt: 0)
    renderer.setValue(NSValue(cgRect: page), forKey: "paperRect")
    renderer.setValue(NSValue(cgRect: page), forKey: "printableRect")
    let count = max(renderer.numberOfPages, 1)
    renderer.prepare(forDrawingPages: NSRange(location: 0, length: count))
    return UIGraphicsPDFRenderer(bounds: page).pdfData { context in
      for index in 0..<count {
        context.beginPage()
        renderer.drawPage(at: index, in: page)
      }
    }
  }
}

/// A roll printer offers papers by width: the one nearest the chosen roll.
private final class Roll: NSObject, UIPrintInteractionControllerDelegate {
  private let size: CGSize

  init(widthMm: Double) {
    size = Roll.paper(widthMm: widthMm)
  }

  static func paper(widthMm: Double) -> CGSize {
    let width = CGFloat(widthMm) / 25.4 * 72
    return CGSize(width: width, height: width * 4)
  }

  func printInteractionController(
    _ controller: UIPrintInteractionController,
    choosePaper paperList: [UIPrintPaper]
  ) -> UIPrintPaper {
    UIPrintPaper.bestPaper(forPageSize: size, withPapersFrom: paperList)
  }
}
