import ExpoModulesCore
import UIKit

/// AirPrint for the Pass: the print dialogue by hand, the printer picker once, and printing to that printer with no dialogue.
public class TicketPrintModule: Module {
  private var roll: Roll?

  public func definition() -> ModuleDefinition {
    Name("TicketPrint")

    AsyncFunction("print") { (html: String, widthMm: Double, jobName: String, promise: Promise) in
      let controller = self.controller(html: html, widthMm: widthMm, jobName: jobName)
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
          let controller = self.controller(html: html, widthMm: widthMm, jobName: jobName)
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

  private func controller(html: String, widthMm: Double, jobName: String) -> UIPrintInteractionController {
    let controller = UIPrintInteractionController.shared
    let info = UIPrintInfo.printInfo()
    info.outputType = .grayscale
    info.jobName = jobName
    controller.printInfo = info
    controller.printFormatter = UIMarkupTextPrintFormatter(markupText: html)
    let roll = Roll(widthMm: widthMm)
    self.roll = roll
    controller.delegate = roll
    return controller
  }
}

/// A roll printer offers papers by width: the one nearest the chosen roll.
private final class Roll: NSObject, UIPrintInteractionControllerDelegate {
  private let width: CGFloat

  init(widthMm: Double) {
    width = CGFloat(widthMm) / 25.4 * 72
  }

  func printInteractionController(
    _ controller: UIPrintInteractionController,
    choosePaper paperList: [UIPrintPaper]
  ) -> UIPrintPaper {
    UIPrintPaper.bestPaper(forPageSize: CGSize(width: width, height: width * 4), withPapersFrom: paperList)
  }
}
