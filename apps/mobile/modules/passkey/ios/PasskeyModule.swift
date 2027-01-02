import AuthenticationServices
import ExpoModulesCore
import LocalAuthentication

/// iOS's passkey sheet, given the WebAuthn options as the API writes them and answering in the JSON a browser sends.
/// Any refusal, an app the relying party's webcredentials does not name among them, comes back as closed (sc-86888).
public class PasskeyModule: Module {
  private var asking: Asking?

  public func definition() -> ModuleDefinition {
    Name("Passkey")

    Function("biometry") { () -> String in
      let context = LAContext()
      guard context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil) else { return "none" }
      switch context.biometryType {
      case .faceID: return "faceId"
      case .touchID: return "touchId"
      default: return "none"
      }
    }

    AsyncFunction("make") { (optionsJson: String, promise: Promise) in
      guard let options = Self.object(optionsJson),
            let rp = options["rp"] as? [String: Any], let rpId = rp["id"] as? String,
            let user = options["user"] as? [String: Any],
            let challenge = Self.bytes(options["challenge"]), let userId = Self.bytes(user["id"])
      else {
        promise.resolve(Self.closed("options unreadable"))
        return
      }
      let provider = ASAuthorizationPlatformPublicKeyCredentialProvider(relyingPartyIdentifier: rpId)
      let request = provider.createCredentialRegistrationRequest(
        challenge: challenge, name: user["name"] as? String ?? "", userID: userId)
      request.userVerificationPreference = .required
      if #available(iOS 17.4, *) {
        request.excludedCredentials = Self.descriptors(options["excludeCredentials"])
      }
      self.ask(request, promise)
    }.runOnQueue(.main)

    AsyncFunction("use") { (optionsJson: String, promise: Promise) in
      guard let options = Self.object(optionsJson), let rpId = options["rpId"] as? String,
            let challenge = Self.bytes(options["challenge"])
      else {
        promise.resolve(Self.closed("options unreadable"))
        return
      }
      let provider = ASAuthorizationPlatformPublicKeyCredentialProvider(relyingPartyIdentifier: rpId)
      let request = provider.createCredentialAssertionRequest(challenge: challenge)
      request.userVerificationPreference = .required
      request.allowedCredentials = Self.descriptors(options["allowCredentials"])
      self.ask(request, promise)
    }.runOnQueue(.main)
  }

  private func ask(_ request: ASAuthorizationRequest, _ promise: Promise) {
    let controller = ASAuthorizationController(authorizationRequests: [request])
    let window = appContext?.utilities?.currentViewController()?.view.window
    let asking = Asking(window: window) { answer in
      self.asking = nil
      promise.resolve(answer)
    }
    self.asking = asking
    controller.delegate = asking
    controller.presentationContextProvider = asking
    controller.performRequests()
  }

  private static func descriptors(_ raw: Any?) -> [ASAuthorizationPlatformPublicKeyCredentialDescriptor] {
    ((raw as? [[String: Any]]) ?? []).compactMap { one in
      bytes(one["id"]).map { ASAuthorizationPlatformPublicKeyCredentialDescriptor(credentialID: $0) }
    }
  }

  private static func object(_ json: String) -> [String: Any]? {
    guard let data = json.data(using: .utf8) else { return nil }
    return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
  }

  static func bytes(_ raw: Any?) -> Data? {
    guard var text = raw as? String else { return nil }
    text = text.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
    text += String(repeating: "=", count: (4 - text.count % 4) % 4)
    return Data(base64Encoded: text)
  }

  static func text(_ data: Data) -> String {
    data.base64EncodedString()
      .replacingOccurrences(of: "+", with: "-")
      .replacingOccurrences(of: "/", with: "_")
      .replacingOccurrences(of: "=", with: "")
  }

  static func closed(_ reason: String) -> [String: String] {
    ["outcome": "closed", "reason": reason]
  }
}

private final class Asking: NSObject, ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
  private let window: UIWindow?
  private let answer: ([String: String]) -> Void

  init(window: UIWindow?, answer: @escaping ([String: String]) -> Void) {
    self.window = window
    self.answer = answer
  }

  func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
    window ?? ASPresentationAnchor()
  }

  func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
    var response: [String: String]
    let id: Data

    switch authorization.credential {
    case let made as ASAuthorizationPlatformPublicKeyCredentialRegistration:
      guard let attestation = made.rawAttestationObject else {
        answer(PasskeyModule.closed("no attestation object"))
        return
      }
      id = made.credentialID
      response = [
        "clientDataJSON": PasskeyModule.text(made.rawClientDataJSON),
        "attestationObject": PasskeyModule.text(attestation),
      ]
    case let used as ASAuthorizationPlatformPublicKeyCredentialAssertion:
      id = used.credentialID
      response = [
        "clientDataJSON": PasskeyModule.text(used.rawClientDataJSON),
        "authenticatorData": PasskeyModule.text(used.rawAuthenticatorData),
        "signature": PasskeyModule.text(used.signature),
        "userHandle": PasskeyModule.text(used.userID),
      ]
    default:
      answer(PasskeyModule.closed("not a passkey"))
      return
    }

    let credential: [String: Any] = [
      "id": PasskeyModule.text(id),
      "rawId": PasskeyModule.text(id),
      "type": "public-key",
      "response": response,
    ]
    guard let data = try? JSONSerialization.data(withJSONObject: credential),
          let json = String(data: data, encoding: .utf8)
    else {
      answer(PasskeyModule.closed("answer unwritable"))
      return
    }
    answer(["outcome": "done", "credential": json])
  }

  func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
    answer(PasskeyModule.closed((error as NSError).localizedDescription))
  }
}
