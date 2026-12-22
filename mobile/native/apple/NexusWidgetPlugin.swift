import Foundation
import Capacitor
import WidgetKit

/// NexusWidget — minimal Capacitor plugin living in the App target (wired in by
/// scripts/enable-widget.py after `cap add ios`). The web app calls
/// `Capacitor.Plugins.NexusWidget.setSnapshot({ json })` whenever the chat list or
/// unread counts change; the plugin stores the JSON in the App Group container and
/// asks WidgetKit to refresh, so the home-screen widget shows the same snapshot.
///
/// If the App Group is unavailable (e.g. an unsigned sideload build without the
/// group entitlement), the write is skipped silently — the web app never depends on it.
@objc(NexusWidgetPlugin)
public class NexusWidgetPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "NexusWidgetPlugin"
    public let jsName = "NexusWidget"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "setSnapshot", returnType: CAPPluginReturnPromise)
    ]

    public static let appGroup = "group.hu.qyopy.nexus"
    public static let snapshotKey = "nexus.widgetSnapshot"

    @objc func setSnapshot(_ call: CAPPluginCall) {
        guard let json = call.getString("json") else {
            call.reject("missing json")
            return
        }
        if let defaults = UserDefaults(suiteName: NexusWidgetPlugin.appGroup) {
            defaults.set(json, forKey: NexusWidgetPlugin.snapshotKey)
        }
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve()
    }
}
