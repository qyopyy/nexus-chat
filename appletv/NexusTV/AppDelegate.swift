import UIKit
import WebKit

/// Full-screen Nexus on Apple TV. The Siri remote click is a click. Menu goes back in the site.
@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        let window = UIWindow(frame: UIScreen.main.bounds)
        window.rootViewController = TVWebController()
        window.makeKeyAndVisible()
        self.window = window
        return true
    }
}

final class TVWebController: UIViewController, WKNavigationDelegate {
    private var web: WKWebView!
    private let fallback = UILabel()

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        web = WKWebView(frame: view.bounds, configuration: config)
        web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        web.navigationDelegate = self
        web.isOpaque = false
        web.backgroundColor = .black
        web.customUserAgent = "Mozilla/5.0 (AppleTV; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) NexusTV"
        view.addSubview(web)

        fallback.text = "Can't reach Nexus. Check the network, then press Select."
        fallback.textColor = .white
        fallback.textAlignment = .center
        fallback.numberOfLines = 0
        fallback.font = .preferredFont(forTextStyle: .title2)
        fallback.frame = view.bounds
        fallback.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        fallback.isHidden = true
        view.addSubview(fallback)

        let raw = Bundle.main.object(forInfoDictionaryKey: "NexusURL") as? String
        let url = URL(string: raw ?? "") ?? URL(string: "https://nexusproject.cc")!
        web.load(URLRequest(url: url))
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        fallback.isHidden = true
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        fallback.isHidden = false
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        fallback.isHidden = false
    }

    override func pressesEnded(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
        for press in presses where press.type == .select && !fallback.isHidden {
            fallback.isHidden = true
            web.reload()
            return
        }
        for press in presses where press.type == .menu && web.canGoBack {
            web.goBack()
            return
        }
        super.pressesEnded(presses, with: event)
    }
}
