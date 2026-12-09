import ExpoModulesCore
import UniformTypeIdentifiers

public class PasteControlModule: Module {
  public func definition() -> ModuleDefinition {
    Name("PasteControl")

    View(PasteControlView.self) {
      Events("onPasted")

      Prop("backgroundColor") { (view, color: UIColor?) in
        view.background = color
      }

      Prop("foregroundColor") { (view, color: UIColor?) in
        view.foreground = color
      }

      OnViewDidUpdateProps { view in
        view.build()
      }
    }
  }
}

/// expo-clipboard's control is given its target before its paste configuration, so its first build cannot paste, and every prop update rebuilds it (sc-57731).
class PasteControlView: ExpoView {
  let onPasted = EventDispatcher()

  var background: UIColor?
  var foreground: UIColor?

  private var control: UIView?
  private var builtWith: (UIColor?, UIColor?)?

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    pasteConfiguration = UIPasteConfiguration(acceptableTypeIdentifiers: [
      UTType.utf8PlainText.identifier,
      UTType.plainText.identifier,
      UTType.url.identifier,
    ])
  }

  func build() {
    guard #available(iOS 16.0, *) else { return }
    if let builtWith, builtWith.0 == background, builtWith.1 == foreground { return }
    builtWith = (background, foreground)

    let configuration = UIPasteControl.Configuration()
    configuration.baseBackgroundColor = background
    configuration.baseForegroundColor = foreground
    configuration.cornerStyle = .capsule
    configuration.displayMode = .iconAndLabel

    let built = UIPasteControl(configuration: configuration)
    built.translatesAutoresizingMaskIntoConstraints = false
    built.target = self

    control?.removeFromSuperview()
    addSubview(built)
    control = built
    NSLayoutConstraint.activate([
      built.topAnchor.constraint(equalTo: topAnchor),
      built.bottomAnchor.constraint(equalTo: bottomAnchor),
      built.leadingAnchor.constraint(equalTo: leadingAnchor),
      built.trailingAnchor.constraint(equalTo: trailingAnchor),
    ])
  }

  override func paste(itemProviders: [NSItemProvider]) {
    if let provider = itemProviders.first(where: { $0.canLoadObject(ofClass: String.self) }) {
      _ = provider.loadObject(ofClass: String.self) { text, _ in
        self.send(text ?? "")
      }
    } else if let provider = itemProviders.first(where: { $0.canLoadObject(ofClass: URL.self) }) {
      _ = provider.loadObject(ofClass: URL.self) { url, _ in
        self.send(url?.absoluteString ?? "")
      }
    } else if !itemProviders.isEmpty {
      send("")
    }
  }

  private func send(_ text: String) {
    DispatchQueue.main.async {
      self.onPasted(["text": text])
    }
  }
}
