// Simulator fixture for browser apps built on WKWebView. The top and bottom
// insets approximate browser chrome. Each launch gets an empty website store.
import UIKit
import WebKit

@main
class TestBrowser: UIResponder, UIApplicationDelegate {
    var window: UIWindow?

    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        let window = UIWindow(frame: UIScreen.main.bounds)
        let controller = UIViewController()
        window.rootViewController = controller
        let configuration = WKWebViewConfiguration()
        configuration.allowsInlineMediaPlayback = true
        configuration.websiteDataStore = .nonPersistent()
        let rect = window.bounds.inset(by: UIEdgeInsets(top: 60, left: 0, bottom: 106, right: 0))
        let web = WKWebView(frame: rect, configuration: configuration)
        web.customUserAgent = CommandLine.arguments[2]
        controller.view.addSubview(web)
        self.window = window
        window.makeKeyAndVisible()
        web.load(URLRequest(url: URL(string: CommandLine.arguments[1])!))
        return true
    }
}
