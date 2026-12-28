import AuthenticationServices
import Capacitor
import Foundation
import LocalAuthentication
import Security
import UIKit

/// What the 999 Studio web app cannot do by itself on an iPhone (1.111.0). The app loads its screens from
/// nexusproject.cc; they call this as `Capacitor.Plugins.StudioVault`.
///
/// - Secrets behind Face ID or Touch ID. They are in the Keychain of this device, bound to the faces or fingers
///   that are enrolled now, and iOS hands one over only after it has recognised its owner. Enrolling another face
///   throws them away. Nothing is synced or backed up.
/// - A cover over the studio while it is not in front, so the app switcher doesn't show a song.
/// - Project files opened from Files, Mail or AirDrop, handed to the web app piece by piece.
/// - Sign in with Apple. It needs the capability on the App ID; without it iOS answers with an error, and the
///   studio offers the other ways of signing in.
@objc(StudioVaultPlugin)
public class StudioVaultPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "StudioVaultPlugin"
    public let jsName = "StudioVault"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "put", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "take", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "drop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cover", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openedFile", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readFile", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "doneWithFile", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "appleSignIn", returnType: CAPPluginReturnPromise)
    ]

    private let service = "hu.qyopy.daw.vault"
    private var covers = false
    private var coverView: UIView?
    private var opened: URL?
    private var appleCall: CAPPluginCall?

    override public func load() {
        let center = NotificationCenter.default
        center.addObserver(self, selector: #selector(coverUp), name: UIApplication.willResignActiveNotification, object: nil)
        center.addObserver(self, selector: #selector(uncover), name: UIApplication.didBecomeActiveNotification, object: nil)
        center.addObserver(self, selector: #selector(openedURL(_:)), name: .capacitorOpenURL, object: nil)
    }

    deinit {
        NotificationCenter.default.removeObserver(self)
    }

    // MARK: - Secrets

    private func item(_ name: String) -> [String: Any] {
        return [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: name
        ]
    }

    @objc func available(_ call: CAPPluginCall) {
        let context = LAContext()
        var problem: NSError?
        var kind = "none"
        if context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &problem) {
            switch context.biometryType {
            case .faceID: kind = "face"
            case .touchID: kind = "touch"
            case .none: kind = "none"
            default: kind = "optic"
            }
        }
        call.resolve(["biometry": kind])
    }

    @objc func put(_ call: CAPPluginCall) {
        guard let name = call.getString("name"), !name.isEmpty,
              let value = call.getString("value"), let data = value.data(using: .utf8), data.count <= 4096 else {
            call.reject("Nothing to keep")
            return
        }
        var problem: Unmanaged<CFError>?
        guard let access = SecAccessControlCreateWithFlags(nil, kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly, .biometryCurrentSet, &problem) else {
            call.reject("This device can't keep it")
            return
        }
        SecItemDelete(item(name) as CFDictionary)
        var new = item(name)
        new[kSecValueData as String] = data
        new[kSecAttrAccessControl as String] = access
        let status = SecItemAdd(new as CFDictionary, nil)
        if status == errSecSuccess {
            call.resolve()
        } else {
            call.reject("The Keychain answered \(status)")
        }
    }

    @objc func take(_ call: CAPPluginCall) {
        guard let name = call.getString("name"), !name.isEmpty else {
            call.reject("Nothing to open")
            return
        }
        let context = LAContext()
        context.localizedReason = call.getString("reason") ?? "Open 999 Studio"
        // The studio has its own PIN or password beside this, so iOS doesn't offer one of its own.
        context.localizedFallbackTitle = ""
        var wanted = item(name)
        wanted[kSecReturnData as String] = true
        wanted[kSecMatchLimit as String] = kSecMatchLimitOne
        wanted[kSecUseAuthenticationContext as String] = context
        DispatchQueue.global(qos: .userInitiated).async {
            var found: CFTypeRef?
            let status = SecItemCopyMatching(wanted as CFDictionary, &found)
            if status == errSecSuccess, let data = found as? Data, let value = String(data: data, encoding: .utf8) {
                call.resolve(["value": value])
            } else if status == errSecUserCanceled {
                call.reject("cancelled")
            } else if status == errSecItemNotFound {
                call.reject("gone") // never kept, or the enrolled faces or fingers have changed since
            } else {
                call.reject("The Keychain answered \(status)")
            }
        }
    }

    @objc func drop(_ call: CAPPluginCall) {
        if let name = call.getString("name"), !name.isEmpty {
            SecItemDelete(item(name) as CFDictionary)
        }
        call.resolve()
    }

    // MARK: - The cover

    @objc func cover(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false
        DispatchQueue.main.async {
            self.covers = on
            if !on { self.uncover() }
            call.resolve()
        }
    }

    @objc private func coverUp() {
        guard covers, coverView == nil, let host = bridge?.viewController?.view else { return }
        let view = UIView(frame: host.bounds)
        view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.backgroundColor = UIColor(red: 7 / 255, green: 4 / 255, blue: 15 / 255, alpha: 1)
        let label = UILabel()
        label.text = "999"
        label.font = .systemFont(ofSize: 56, weight: .black)
        label.textColor = UIColor(red: 183 / 255, green: 155 / 255, blue: 255 / 255, alpha: 1)
        label.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(label)
        NSLayoutConstraint.activate([
            label.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            label.centerYAnchor.constraint(equalTo: view.centerYAnchor)
        ])
        host.addSubview(view)
        coverView = view
    }

    @objc private func uncover() {
        coverView?.removeFromSuperview()
        coverView = nil
    }

    // MARK: - A project file from Files, Mail or AirDrop

    @objc private func openedURL(_ note: Notification) {
        guard let info = note.object as? [String: Any], let url = info["url"] as? URL, url.isFileURL else { return }
        opened = url
        notifyListeners("fileOpened", data: ["name": url.lastPathComponent], retainUntilConsumed: true)
    }

    @objc func openedFile(_ call: CAPPluginCall) {
        guard let url = opened else {
            call.resolve([:])
            return
        }
        let access = url.startAccessingSecurityScopedResource()
        defer { if access { url.stopAccessingSecurityScopedResource() } }
        let size = (try? FileManager.default.attributesOfItem(atPath: url.path)[.size] as? NSNumber)?.int64Value ?? 0
        call.resolve(["name": url.lastPathComponent, "size": size])
    }

    @objc func readFile(_ call: CAPPluginCall) {
        guard let url = opened else {
            call.reject("No file was opened")
            return
        }
        let offset = UInt64(max(0, call.getDouble("offset") ?? 0))
        let length = min(4 * 1024 * 1024, max(1, call.getInt("length") ?? 1024 * 1024))
        DispatchQueue.global(qos: .userInitiated).async {
            let access = url.startAccessingSecurityScopedResource()
            defer { if access { url.stopAccessingSecurityScopedResource() } }
            do {
                let file = try FileHandle(forReadingFrom: url)
                defer { try? file.close() }
                try file.seek(toOffset: offset)
                let data = try file.read(upToCount: length) ?? Data()
                call.resolve(["data": data.base64EncodedString()])
            } catch {
                call.reject("That file can't be read")
            }
        }
    }

    @objc func doneWithFile(_ call: CAPPluginCall) {
        // iOS puts a copy in the app's Inbox when a file is sent to it: take that away again
        if let url = opened, url.path.contains("/Inbox/") {
            try? FileManager.default.removeItem(at: url)
        }
        opened = nil
        call.resolve()
    }

    // MARK: - Sign in with Apple

    @objc func appleSignIn(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.appleCall?.reject("cancelled")
            self.appleCall = call
            let request = ASAuthorizationAppleIDProvider().createRequest()
            request.requestedScopes = [.fullName, .email]
            request.nonce = call.getString("nonce")
            let controller = ASAuthorizationController(authorizationRequests: [request])
            controller.delegate = self
            controller.presentationContextProvider = self
            controller.performRequests()
        }
    }
}

extension StudioVaultPlugin: ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
    public func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        return bridge?.viewController?.view.window ?? ASPresentationAnchor()
    }

    public func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
        let call = appleCall
        appleCall = nil
        guard let person = authorization.credential as? ASAuthorizationAppleIDCredential,
              let token = person.identityToken, let text = String(data: token, encoding: .utf8) else {
            call?.reject("Apple sent no token")
            return
        }
        call?.resolve([
            "identityToken": text,
            // Apple tells the name only the very first time
            "givenName": person.fullName?.givenName ?? "",
            "familyName": person.fullName?.familyName ?? ""
        ])
    }

    public func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        let call = appleCall
        appleCall = nil
        if (error as? ASAuthorizationError)?.code == .canceled {
            call?.reject("cancelled")
        } else {
            call?.reject("unavailable")
        }
    }
}
