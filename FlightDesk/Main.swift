import AppKit
import WebKit
import Security
import UniformTypeIdentifiers

final class WindowDragHandle: NSView {
    override func mouseDown(with event: NSEvent) {
        if event.clickCount == 1 { window?.performDrag(with: event) }
    }
}

// A fresh WebKit view reads an atomically written synthetic draft, using the production startup contract.
private final class DraftReloadProbe: NSObject, WKNavigationDelegate {
    private var view: WKWebView!
    private let completion: () -> Void
    init(state: String, completion: @escaping () -> Void) {
        self.completion = completion
        super.init()
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.addUserScript(WKUserScript(source: "window.flightDeskState = " + state + "; window.flightDeckTourCompleted = true; window.flightDeckWeather = {request: async () => []};", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        view = WKWebView(frame: NSRect(x: 0, y: 0, width: 960, height: 760), configuration: config)
        view.navigationDelegate = self
        let url = Bundle.main.url(forResource: "FlightDesk", withExtension: "html")!
        view.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        webView.evaluateJavaScript("""
        (() => {
          const draft = data.flightDraft;
          if (!draft || draft.owner !== 'draft-disk-test' || draft.step !== 2) throw Error('Draft not restored from disk');
          cloudSession = {user:{id:draft.owner}, expiresAt:Date.now()+3600000}; journalOwner=draft.owner; queueCloudSync=()=>{};
          requestNewFlight(); if (!byId('resumeFlightDraft')) throw Error('Missing draft prompt after restart');
          byId('resumeFlightDraft').click(); const form=byId('editForm');
          if(form.dataset.planningStep!=='2'||form.elements.pax.value!=='7'||form.elements.baggageKg.value!=='140'||form.elements.cargoKg.value!=='14')throw Error('Draft values or step changed');
          return 'PASS: macOS atomic draft file and fresh WebKit startup restore values, owner, prompt and last step';
        })()
        """) { value, error in
            if let error { fputs("\(error)\n", stderr); exit(1) }
            print(value ?? "Missing draft result"); self.completion()
        }
    }
}

final class FlightDesk: NSObject, NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, WKScriptMessageHandlerWithReply {
    // Match the header height in style.css.
    private let toolbarHeight: CGFloat = 56
    private var window: NSWindow!
    private var windowIsClosing = false
    private var waitingForDraftOnQuit = false
    private let preferredContentSize = NSSize(width: 1500, height: 900)
    private var windowedContentSize = NSSize.zero
    private var unconstrainedContentMaxSize = NSSize.zero
    private var windowedFrame: NSRect?
    private var draftProbe: DraftReloadProbe?
    private var draftPersistenceChecked = false
    private var nativeControlsTest = false
    private var nativeControlsFrame = NSRect.zero
    private var webView: WKWebView!
    private var googleOAuth: GoogleOAuth?
    private let appUpdater = AppUpdater()
    private let densityTesting = CommandLine.arguments.contains("--ui-density-test")
    private let shortcutTest = CommandLine.arguments.contains("--shortcut-test")
    private var shortcutQuitKeyDown: TimeInterval?
    private let testing = CommandLine.arguments.contains("--shortcut-test") || CommandLine.arguments.contains("--self-test") || CommandLine.arguments.contains("--ui-density-test")
    private var stateURL: URL {
        FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("FlightDesk/state.json")
    }

    private func configureApplicationMenu() {
        let language = Locale.preferredLanguages.compactMap {
            Locale(identifier: $0).language.languageCode?.identifier
        }.first { $0 == "ru" || $0 == "en" } ?? "en"
        let menu = NSMenu()
        let applicationItem = NSMenuItem()
        let applicationMenu = NSMenu(title: "FlightDeck")
        let quit = NSMenuItem(title: language == "ru" ? "Завершить FlightDeck" : "Quit FlightDeck",
                              action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        quit.keyEquivalentModifierMask = [.command]
        quit.target = NSApp
        applicationMenu.addItem(quit)
        applicationItem.submenu = applicationMenu
        menu.addItem(applicationItem)

        let fileTitle = language == "ru" ? "Файл" : "File"
        let fileItem = NSMenuItem(title: fileTitle, action: nil, keyEquivalent: "")
        let fileMenu = NSMenu(title: fileTitle)
        let close = NSMenuItem(title: language == "ru" ? "Закрыть окно" : "Close Window",
                               action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        fileMenu.addItem(close)
        fileItem.submenu = fileMenu
        menu.addItem(fileItem)

        let viewTitle = language == "ru" ? "Вид" : "View"
        let viewItem = NSMenuItem(title: viewTitle, action: nil, keyEquivalent: "")
        let viewMenu = NSMenu(title: viewTitle)
        let fullScreen = NSMenuItem(title: language == "ru" ? "Полноэкранный режим" : "Full Screen",
                                    action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f")
        fullScreen.keyEquivalentModifierMask = [.control, .command]
        viewMenu.addItem(fullScreen)
        viewItem.submenu = viewMenu
        menu.addItem(viewItem)
        NSApp.mainMenu = menu
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        configureApplicationMenu()
        let configuration = WKWebViewConfiguration()
        if testing { configuration.websiteDataStore = .nonPersistent() }
        let controller = configuration.userContentController
        controller.add(self, name: "exportBackup")
        controller.add(self, name: "googleSignIn")
        controller.add(self, name: "completeOnboarding")
        controller.addScriptMessageHandler(self, contentWorld: .page, name: "aviationWeather")
        controller.add(self, name: "copyWeather")
        if !testing {
            controller.add(self, name: "updateApplication")
            controller.addScriptMessageHandler(self, contentWorld: .page, name: "sessionStore")
        }
        let completed = testing || UserDefaults.standard.bool(forKey: "flightdeck.onboarding.v1")
        controller.addUserScript(WKUserScript(source: "window.flightDeckTourCompleted = \(completed); window.flightDeckNativeWindow = true;",
            injectionTime: .atDocumentStart, forMainFrameOnly: true))
        let languages = testing ? ["ru"] : Locale.preferredLanguages
        if let encoded = try? JSONEncoder().encode(languages),
           let json = String(data: encoded, encoding: .utf8) {
            controller.addUserScript(WKUserScript(source: """
                window.flightDeckSystemLanguages = \(json);
                """, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        if !testing {
            if let key = UserDefaults.standard.string(forKey: "yandexMapsJavaScriptKey"),
               let encoded = try? JSONEncoder().encode(key),
               let json = String(data: encoded, encoding: .utf8) {
                controller.addUserScript(WKUserScript(source: "window.flightDeckMapsKey = " + json,
                    injectionTime: .atDocumentStart, forMainFrameOnly: true))
            }
        }
        if !testing {
            controller.add(self, name: "saveState")
            if let raw = try? Data(contentsOf: stateURL),
               let json = try? JSONSerialization.jsonObject(with: raw),
               let clean = try? JSONSerialization.data(withJSONObject: json),
               let text = String(data: clean, encoding: .utf8) {
                controller.addUserScript(WKUserScript(source: "window.flightDeskState = " + text,
                    injectionTime: .atDocumentStart, forMainFrameOnly: true))
            }
        }
        webView = WKWebView(frame: .zero, configuration: configuration)
        appUpdater.status = { [weak self] state in
            guard let data = try? JSONEncoder().encode(state), let json = String(data: data, encoding: .utf8) else { return }
            self?.webView.evaluateJavaScript("window.flightDeckUpdateStatus?.(\(json))")
        }
        appUpdater.available = { [weak self] version, notes in
            guard let data = try? JSONEncoder().encode([version, notes]),
                  let json = String(data: data, encoding: .utf8) else { return }
            self?.webView.evaluateJavaScript("window.flightDeckUpdateAvailable?.(...\(json))")
        }
        webView.navigationDelegate = self
        webView.uiDelegate = self
        let style: NSWindow.StyleMask = [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView]
        windowedContentSize = fittedContentSize(on: NSScreen.main, style: style)
        window = NSWindow(contentRect: NSRect(origin: .zero, size: windowedContentSize),
                          styleMask: style, backing: .buffered, defer: false)
        window.delegate = self
        // Swift owns this window; AppKit must not release it separately on close.
        window.isReleasedWhenClosed = false
        window.title = "FlightDeck"
        window.appearance = NSAppearance(named: .darkAqua)
        window.backgroundColor = NSColor(srgbRed: 9.0 / 255, green: 13.0 / 255, blue: 22.0 / 255, alpha: 1)
        window.collectionBehavior.insert(.fullScreenPrimary)
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent = true
        window.titlebarSeparatorStyle = .none
        window.toolbar = NSToolbar(identifier: "FlightDeck.WindowToolbar")
        window.toolbarStyle = .unified
        window.contentView = webView
        unconstrainedContentMaxSize = window.contentMaxSize
        window.contentMinSize = windowedContentSize
        window.contentMaxSize = windowedContentSize
        let dragHandle = WindowDragHandle(frame: .zero)
        dragHandle.translatesAutoresizingMaskIntoConstraints = false
        webView.addSubview(dragHandle)
        NSLayoutConstraint.activate([
            dragHandle.leadingAnchor.constraint(equalTo: webView.leadingAnchor, constant: 106),
            dragHandle.trailingAnchor.constraint(equalTo: webView.trailingAnchor, constant: -220),
            dragHandle.topAnchor.constraint(equalTo: webView.topAnchor),
            dragHandle.heightAnchor.constraint(equalToConstant: toolbarHeight)
        ])
        window.center()
        if !testing {
            window.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps: true)
        }
        guard let html = Bundle.main.url(forResource: "FlightDesk", withExtension: "html") else { exit(1) }
        webView.loadFileURL(html, allowingReadAccessTo: html.deletingLastPathComponent())
        if testing {
            let timeout: TimeInterval = densityTesting ? 240 : 180
            DispatchQueue.main.asyncAfter(deadline: .now() + timeout) {
                fputs("FlightDeck UI verification exceeded \(Int(timeout)) seconds\n", stderr)
                exit(2)
            }
        }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        guard !flag, let window else { return true }
        windowIsClosing = false
        window.makeKeyAndOrderFront(nil)
        lockWindowedSize()
        alignNativeToolbar()
        return false
    }

    private func flushPlannerDraft(completion: @escaping () -> Void = {}) {
        guard let webView else { completion(); return }
        webView.evaluateJavaScript("document.querySelector('#editForm')?.flushPlannerDraft?.();true") { _, _ in
            completion()
        }
    }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        guard webView != nil else { return .terminateNow }
        guard !waitingForDraftOnQuit else { return .terminateLater }
        waitingForDraftOnQuit = true
        if shortcutTest {
            let age = shortcutQuitKeyDown.map { ProcessInfo.processInfo.systemUptime - $0 }
            guard let age, age < 0.9 else {
                fputs("Command-Q did not start immediately after a short key press\n",stderr)
                exit(1)
            }
        }
        flushPlannerDraft {
            sender.reply(toApplicationShouldTerminate: true)
        }
        return .terminateLater
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        if message.name == "aviationWeather" {
            guard message.frameInfo.isMainFrame,
                  message.frameInfo.request.url?.standardizedFileURL == Bundle.main.url(forResource: "FlightDesk", withExtension: "html")?.standardizedFileURL,
                  let body = message.body as? [String: Any], let product = body["product"] as? String,
                  ["metar", "taf"].contains(product), let ids = body["ids"] as? [String],
                  !ids.isEmpty, ids.count <= 25, ids.allSatisfy({ $0.range(of: "^[A-Z]{4}$", options: .regularExpression) != nil }) else {
                replyHandler(nil, "Invalid weather request"); return
            }
            requestWeather(product: product, ids: ids, path: "data", reply: replyHandler)
            return
        }
        guard message.name == "sessionStore", message.frameInfo.isMainFrame,
              message.frameInfo.request.url?.standardizedFileURL == Bundle.main.url(forResource: "FlightDesk", withExtension: "html")?.standardizedFileURL,
              let request = message.body as? [String: String], let operation = request["operation"] else {
            replyHandler(nil, "Invalid session storage request")
            return
        }
        let key: [String: Any] = [kSecClass as String: kSecClassGenericPassword,
                                  kSecAttrService as String: "local.flightdesk.app",
                                  kSecAttrAccount as String: "supabase-session"]
        var status: OSStatus
        switch operation {
        case "read":
            var query = key
            query[kSecReturnData as String] = true
            var item: CFTypeRef?
            status = SecItemCopyMatching(query as CFDictionary, &item)
            if status == errSecItemNotFound { replyHandler(NSNull(), nil); return }
            if status == errSecSuccess, let bytes = item as? Data, let value = String(data: bytes, encoding: .utf8) {
                replyHandler(value, nil)
                return
            }
        case "write":
            guard let value = request["value"], value.utf8.count <= 65_536 else {
                replyHandler(nil, "Invalid session data")
                return
            }
            let fields = [kSecValueData as String: Data(value.utf8)]
            status = SecItemUpdate(key as CFDictionary, fields as CFDictionary)
            if status == errSecItemNotFound { status = SecItemAdd(key.merging(fields) { _, new in new } as CFDictionary, nil) }
        case "clear":
            status = SecItemDelete(key as CFDictionary)
            if status == errSecItemNotFound { status = errSecSuccess }
        default:
            replyHandler(nil, "Invalid session storage operation")
            return
        }
        if status == errSecSuccess && operation != "read" { replyHandler(NSNull(), nil) }
        else { replyHandler(nil, "Keychain is unavailable") }
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let text = message.body as? String else { return }
        if message.name == "copyWeather", text.utf8.count <= 100000,
           message.frameInfo.request.url?.standardizedFileURL == Bundle.main.url(forResource: "FlightDesk", withExtension: "html")?.standardizedFileURL {
            NSPasteboard.general.clearContents(); NSPasteboard.general.setString(text, forType: .string); return
        }
        if message.name == "updateApplication" {
            if text == "check" { appUpdater.check() }
            if text == "install" { appUpdater.install() }
            return
        }
        if message.name == "googleSignIn" {
            if googleOAuth != nil { return }
            let auth = GoogleOAuth(anchor: { self.window })
            googleOAuth = auth
            Task { @MainActor in
                var result: [String: String]
                do {
                    let response = try await auth.authorize()
                    result = ["code": response.code, "verifier": response.verifier]
                } catch { result = ["error": "oauth_failed"] }
                googleOAuth = nil
                if let data = try? JSONEncoder().encode(result), let json = String(data: data, encoding: .utf8) {
                    _ = try? await webView.evaluateJavaScript("window.flightDeckGoogleResult?.(\(json))")
                }
            }
            return
        }
        if message.name == "completeOnboarding" {
            UserDefaults.standard.set(true, forKey: "flightdeck.onboarding.v1")
            return
        }
        if message.name == "saveState" {
            do {
                try FileManager.default.createDirectory(at: stateURL.deletingLastPathComponent(), withIntermediateDirectories: true)
                try Data(text.utf8).write(to: stateURL, options: .atomic)
            } catch {
                webView.evaluateJavaScript("notice(tr('Не удалось записать данные на диск. Сохрани резервную копию.'))")
            }
        } else if message.name == "exportBackup" {
            let panel = NSSavePanel()
            panel.nameFieldStringValue = "flightdesk-backup.json"
            panel.allowedContentTypes = [.json]
            panel.beginSheetModal(for: window) { result in
                guard result == .OK, let url = panel.url else { return }
                do { try Data(text.utf8).write(to: url, options: .atomic) }
                catch {
                    self.webView.evaluateJavaScript("notice(tr('Не удалось сохранить резервную копию.'))")
                }
            }
        }
    }

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        guard frame.isMainFrame, let bundled = Bundle.main.url(forResource: "FlightDesk", withExtension: "html"),
              frame.request.url?.standardizedFileURL == bundled.standardizedFileURL else {
            completionHandler(nil)
            return
        }
        let panel = NSOpenPanel()
        panel.canChooseDirectories = false
        panel.canChooseFiles = true
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.allowedContentTypes = [.jpeg, .png, .webP, .json]
        panel.beginSheetModal(for: window) { response in
            completionHandler(response == .OK ? panel.urls : nil)
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if action.navigationType == .linkActivated, action.sourceFrame.isMainFrame,
           let url = action.request.url,
           action.sourceFrame.request.url == Bundle.main.url(forResource: "FlightDesk", withExtension: "html"),
           (url.scheme == "mailto" && !url.path.isEmpty ||
            url.scheme == "https" && url.host == "mail.google.com") {
            if !NSWorkspace.shared.open(url) {
                webView.evaluateJavaScript("notice(tr('Открой ссылку Gmail в форме обратной связи.'))")
            }
            decisionHandler(.cancel)
            return
        }
        if action.navigationType == .linkActivated, action.sourceFrame.isMainFrame,
           let url = action.request.url, url.scheme == "https",
           (url.host == "yandex.ru" && url.path.hasPrefix("/maps") ||
            url.host == "commons.wikimedia.org" && url.path.hasPrefix("/wiki/File:") ||
            url.host == "nbc.aero" && url.path.hasPrefix("/media/gallery/")) {
            NSWorkspace.shared.open(url)
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }

    private func requestWeather(product: String, ids: [String], path: String, reply: @escaping (Any?, String?) -> Void) {
        var components = URLComponents(string: "https://aviationweather.gov/api/\(path)/\(product)")!
        components.queryItems = [URLQueryItem(name: "ids", value: ids.joined(separator: ",")), URLQueryItem(name: "format", value: "json")]
        var request = URLRequest(url: components.url!, timeoutInterval: 20)
        request.setValue("FlightDeck/0.6.4 (virtual flight simulator)", forHTTPHeaderField: "User-Agent")
        URLSession.shared.dataTask(with: request) { [weak self] data, response, error in
            DispatchQueue.main.async {
                if let response = response as? HTTPURLResponse, response.statusCode == 404, path == "data" {
                    self?.requestWeather(product: product, ids: ids, path: "site", reply: reply); return
                }
                guard error == nil, let response = response as? HTTPURLResponse,
                      response.url?.host == "aviationweather.gov", (200...299).contains(response.statusCode) else {
                    reply(nil, "Weather service unavailable"); return
                }
                if response.statusCode == 204 { reply([], nil); return }
                guard let data, data.count <= 2_000_000,
                      let rows = try? JSONSerialization.jsonObject(with: data) as? [[String: Any]] else {
                    reply(nil, "Invalid weather response"); return
                }
                reply(rows, nil)
            }
        }.resume()
    }

    private var changingFullScreen = false

    private func fittedContentSize(on screen: NSScreen?, style: NSWindow.StyleMask) -> NSSize {
        guard let screen else { return preferredContentSize }
        let available = NSWindow.contentRect(forFrameRect: screen.visibleFrame, styleMask: style).size
        return NSSize(width: min(preferredContentSize.width, available.width),
                      height: min(preferredContentSize.height, available.height))
    }

    private func lockWindowedSize() {
        guard !windowIsClosing, let window, !changingFullScreen, !window.styleMask.contains(.fullScreen),
              let screen = window.screen ?? NSScreen.main else { return }
        let area = screen.visibleFrame
        windowedContentSize = fittedContentSize(on: screen, style: window.styleMask)
        window.contentMinSize = .zero
        window.contentMaxSize = unconstrainedContentMaxSize
        var frame = window.frameRect(forContentRect: NSRect(origin: .zero, size: windowedContentSize))
        frame.origin = windowedFrame?.origin ?? window.frame.origin
        frame.origin.x = max(area.minX, min(frame.minX, area.maxX - frame.width))
        frame.origin.y = max(area.minY, min(frame.minY, area.maxY - frame.height))
        if !window.frame.equalTo(frame) { window.setFrame(frame, display: true) }
        window.contentMinSize = windowedContentSize
        window.contentMaxSize = windowedContentSize
        windowedFrame = nil
    }

    func windowShouldZoom(_ window: NSWindow, toFrame newFrame: NSRect) -> Bool { false }
    func windowWillClose(_ notification: Notification) {
        windowIsClosing = true
        flushPlannerDraft()
    }
    func windowDidChangeScreen(_ notification: Notification) { lockWindowedSize() }
    func applicationDidChangeScreenParameters(_ notification: Notification) { lockWindowedSize() }

    func windowWillEnterFullScreen(_ notification: Notification) {
        changingFullScreen = true
        windowedFrame = window.frame
        window.contentMinSize = .zero
        window.contentMaxSize = unconstrainedContentMaxSize
    }

    func windowDidFailToEnterFullScreen(_ window: NSWindow) { changingFullScreen = false; lockWindowedSize() }

    func windowDidExitFullScreen(_ notification: Notification) {
        changingFullScreen = false
        lockWindowedSize()
        alignNativeToolbar()
        if nativeControlsTest { finishNativeControlsTest() }
        if densityTesting { finishDensityReview() }
    }

    func windowWillExitFullScreen(_ notification: Notification) { changingFullScreen = true }

    func windowDidEnterFullScreen(_ notification: Notification) {
        changingFullScreen = false
        alignNativeToolbar()
        if densityTesting {
            DispatchQueue.main.asyncAfter(deadline: .now() + 1) {
                self.verifyToolbarAxis {
                    self.captureTestSnapshot("density-mac-fullscreen") { self.window.toggleFullScreen(nil) }
                }
            }
            return
        }
        if nativeControlsTest { DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { self.window.toggleFullScreen(nil) } }
    }

    func windowDidResize(_ notification: Notification) {
        alignNativeToolbar()
    }

    private func nativeCaptionCenter() -> CGFloat? {
        guard !window.styleMask.contains(.fullScreen),
              let close = window.standardWindowButton(.closeButton), close.superview != nil else { return nil }
        let point = close.convert(NSPoint(x: close.bounds.midX, y: close.bounds.midY), to: webView)
        return webView.isFlipped ? point.y - webView.bounds.minY : webView.bounds.maxY - point.y
    }

    private func alignNativeToolbar() {
        guard !windowIsClosing, let window, window.contentView != nil else { return }
        // Follow AppKit's title bar geometry so its buttons keep their native hit targets.
        let center = (nativeCaptionCenter() ?? toolbarHeight / 2) / webView.pageZoom
        webView.evaluateJavaScript("document.documentElement.style.setProperty('--caption-center', '\(center)px')")
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        alignNativeToolbar()
        guard testing else { return }
        window.orderFrontRegardless()
        if shortcutTest { Task { await verifyShortcuts() } }
        else if densityTesting { reviewDensity() } else { verifyStartup() }
    }
    @MainActor private func verifyShortcuts() async {
        let fullscreen = CommandLine.arguments.contains("--fullscreen")
        func pause(_ ms: UInt64) async { try? await Task.sleep(nanoseconds: ms * 1_000_000) }
        func send(_ type: NSEvent.EventType, _ key: String, _ code: UInt16,
                  _ modifiers: NSEvent.ModifierFlags = [.command], repeated: Bool = false) {
            guard let event = NSEvent.keyEvent(with: type, location: .zero, modifierFlags: modifiers,
                timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
                context: nil, characters: key, charactersIgnoringModifiers: key,
                isARepeat: repeated, keyCode: code) else { exit(1) }
            NSApp.sendEvent(event)
        }
        func until(_ transition: String, _ condition: () -> Bool) async {
            for _ in 0..<200 { if condition() { return }; await pause(75) }
            fputs("Shortcut test timed out: \(transition) (visible=\(window.isVisible), key=\(window.isKeyWindow), fullscreen=\(window.styleMask.contains(.fullScreen)), transitioning=\(changingFullScreen), closing=\(windowIsClosing))\n", stderr)
            exit(1)
        }
        func enterFullScreen() async {
            if !window.styleMask.contains(.fullScreen) { window.toggleFullScreen(nil) }
            await until("enter fullscreen") {
                self.window.styleMask.contains(.fullScreen) && !self.changingFullScreen && self.window.isKeyWindow
            }
        }
        do {
            NSApp.activate(ignoringOtherApps: true)
            window.makeKeyAndOrderFront(nil)
            _ = try await webView.evaluateJavaScript("""
            queueCloudSync=()=>{}; cloudSession={user:{id:'shortcut-test'},expiresAt:Date.now()+3600000};
            journalOwner='shortcut-test'; data={airports:[],flights:[]};editFlight();
            shell.inert=false;splash.classList.add('ready');byId('accessGate').hidden=true;
            byId('editForm').elements.number.focus();byId('editForm').elements.number.value='731';
            byId('editForm').elements.number.dispatchEvent(new Event('input',{bubbles:true}));true
            """)
            await until("focus initial window") { self.window.isKeyWindow }
            if fullscreen { await enterFullScreen() }
            send(.keyDown, "w", 13)
            await until("close with Command-W") { self.windowIsClosing && !self.window.isVisible && !self.changingFullScreen }
            guard !window.isMiniaturized else { fputs("Command-W minimized the window\n",stderr); exit(1) }
            NSApp.activate(ignoringOtherApps: true)
            _ = applicationShouldHandleReopen(NSApp, hasVisibleWindows: false)
            await until("focus reopened window") { self.window.isVisible && self.window.isKeyWindow && !self.windowIsClosing }
            let retained = try await webView.evaluateJavaScript("page==='planner' && byId('editForm').elements.number.value==='731'")
            guard retained as? Bool == true else { exit(1) }
            if fullscreen { await enterFullScreen() }
            let focused = try await webView.evaluateJavaScript("byId('editForm').elements.number.focus(); document.activeElement===byId('editForm').elements.number")
            guard focused as? Bool == true else { fputs("Planner input did not receive focus\n",stderr); exit(1) }
            shortcutQuitKeyDown = ProcessInfo.processInfo.systemUptime
            send(.keyDown,"q",12)
            send(.keyUp,"q",12)
            await pause(5000)
            fputs("Command-Q failed to terminate\n",stderr); exit(1)
        } catch { fputs("Shortcut test: \(error)\n",stderr); exit(1) }
    }

    func applicationWillTerminate(_ notification: Notification) {
        if shortcutTest {
            guard shortcutQuitKeyDown != nil && waitingForDraftOnQuit else { fputs("Premature shortcut termination\n",stderr); exit(1) }
            print("PASS: Command-W closed and reopened the window with the draft intact, a short Command-Q started quit immediately")
        }
    }

    private var densityNativeFrame = NSRect.zero
    private var densityFailed = false
    private func densityLog(_ text: String) {
        print(text)
        let file = URL(fileURLWithPath: FileManager.default.currentDirectoryPath).appendingPathComponent("tests/ui-artifacts/density-results.jsonl")
        let bytes = Data((text + "\n").utf8)
        if !FileManager.default.fileExists(atPath: file.path) { try? bytes.write(to: file) }
        else if let handle = try? FileHandle(forWritingTo: file) {
            defer { try? handle.close() }; _ = try? handle.seekToEnd(); try? handle.write(contentsOf: bytes)
        }
    }
    private func reviewDensity(_ sizeIndex: Int = 0, _ viewIndex: Int = 0) {
        let root = URL(fileURLWithPath: FileManager.default.currentDirectoryPath)
        let fullViews = ["diversion-journal","diversion-history","home-full-route","completed-badges","home","center","flight-weather","journal","fleet","fleet-a350","fleet-b777","aircraft","airports","airport","airport-form","pilot","profile-name","photo-crop","settings","planner","actual","loading","loading-a350","loading-b777","review","edit","draft","stage","fuel","stand","diversion","delete","backup","clear-flights","clear-airports","conflict","replacement","update","calendar","notice","login","splash","tour-0","tour-1","tour-2","tour-3","tour-4","empty-home","empty-journal","large-journal","pilot-achievements","center-stages","feedback","return-prompt","continuation","continuation-actual","home-scheduled","home-active","home-diversion","theme-morning","theme-day","theme-evening","theme-night","suite"]
        let views = sizeIndex < 2 ? fullViews : ["home","center","flight-weather","planner","loading","loading-a350","loading-b777","settings","login","theme-morning","theme-day","theme-evening","theme-night"]
        if sizeIndex == 3 {
            lockWindowedSize()
            densityNativeFrame = window.frame
            webView.evaluateJavaScript("if(tourRoot)finishTour();if(byId('dialog').open)byId('dialog').close();closeCalendar();prepareDensityReview('ru');") { _, _ in
                self.verifyToolbarAxis {
                    self.captureTestSnapshot("density-mac-fixed") { self.window.toggleFullScreen(nil) }
                }
            }
            return
        }
        guard viewIndex < views.count else { reviewDensity(sizeIndex + 1); return }
        if viewIndex == 0 {
            window.contentMinSize = .zero
            window.contentMaxSize = unconstrainedContentMaxSize
            window.setContentSize([NSSize(width: 1500, height: 900), NSSize(width: 960, height: 700), NSSize(width: 800, height: 600)][sizeIndex])
        }
        do {
            let script = try String(contentsOf: root.appendingPathComponent("tests/density-check.js"), encoding: .utf8)
            let helpers = viewIndex == 0 ? try ["layout-check.js", "intro-check.js", "flight-updates-check.js"].map { try String(contentsOf: root.appendingPathComponent("tests/" + $0), encoding: .utf8) }.joined(separator: "\n") + "\nwindow.verifyFlightLayout=verifyFlightLayout;window.verifyIntroExperience=verifyIntroExperience;window.verifyFlightUpdates=verifyFlightUpdates;" : ""
            let initScript = viewIndex == 0 ? helpers + script + "\nprepareDensityReview(language);" : ""
            webView.callAsyncJavaScript(initScript + "\nreturn JSON.stringify(name === 'suite' ? await verifyDensitySuite() : await densityView(name));", arguments: ["language": sizeIndex == 0 ? "ru" : "en", "name": views[viewIndex]], in: nil, in: .page) { result in
                switch result {
                case .failure(let error): self.densityFailed = true; self.densityLog("ERROR \(sizeIndex) \(views[viewIndex]): \(error)")
                case .success(let value):
                    let text = value as? String ?? "null"
                    self.densityLog(text)
                    if let bytes = text.data(using: .utf8), let json = try? JSONSerialization.jsonObject(with: bytes) as? [String: Any],
                       let failures = json["failures"] as? [String], !failures.isEmpty { self.densityFailed = true }
                }
                self.captureTestSnapshot("density-\(sizeIndex)-\(views[viewIndex])") { self.reviewDensity(sizeIndex, viewIndex + 1) }
            }
        } catch { densityLog("ERROR \(error)"); exit(1) }
    }
    private func verifyToolbarAxis(then completion: @escaping () -> Void) {
        let expected = Double(nativeCaptionCenter() ?? toolbarHeight / 2)
        webView.evaluateJavaScript("""
        [...document.querySelectorAll('.window-brand, #utcClock, .window-right .icon-button')].map(element => {
          const box = element.getBoundingClientRect(); return box.top + box.height / 2;
        })
        """) { result, _ in
            let centers = result as? [Double] ?? []
            let aligned = centers.count == 3 && centers.allSatisfy { abs($0 - expected) < 1.5 }
            let nativeOnly = self.window.standardWindowButton(.closeButton) != nil
            self.densityLog("NATIVE toolbar aligned=\(aligned) axis=\(expected) centers=\(centers) native=\(nativeOnly)")
            if !aligned || !nativeOnly { self.densityFailed = true }
            completion()
        }
    }

    private func finishDensityReview() {
        let restored = abs(window.frame.width - densityNativeFrame.width) < 2 && abs(window.frame.height - densityNativeFrame.height) < 2
        let fixed = window.contentMinSize == window.contentMaxSize
        let fits = window.screen?.visibleFrame.insetBy(dx: -1, dy: -1).contains(window.frame) ?? false
        if !fits { densityFailed = true }
        densityLog("NATIVE window fits=\(fits)")
        densityLog("NATIVE fullscreen restored=\(restored) fixed=\(fixed) zoom=\(windowShouldZoom(window, toFrame: .zero))")
        window.performMiniaturize(nil)
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) {
            if !self.window.isMiniaturized { self.densityFailed = true }
            self.densityLog("NATIVE minimized=\(self.window.isMiniaturized)")
            self.window.deminiaturize(nil)
            self.captureTestSnapshot("density-mac-restored") { self.window.performClose(nil); exit(restored && fixed && !self.densityFailed ? 0 : 1) }
        }
    }

    private func captureTestSnapshot(_ name: String, completion: @escaping () -> Void) {
        webView.takeSnapshot(with: nil) { image, error in
            do {
                guard let image, let tiff = image.tiffRepresentation,
                      let png = NSBitmapImageRep(data: tiff)?.representation(using: .png, properties: [:]) else {
                    throw error ?? NSError(domain: "FlightDeckSnapshot", code: 1)
                }
                let folder = URL(fileURLWithPath: FileManager.default.currentDirectoryPath).appendingPathComponent("tests/ui-artifacts")
                try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
                try png.write(to: folder.appendingPathComponent(name + ".png"))
                let releasePreview = ["density-0-diversion-journal","density-0-home-full-route","density-0-completed-badges","density-0-diversion-history","density-0-home", "density-0-journal", "density-0-actual", "density-0-fleet"].contains(name)
                if releasePreview || name.hasPrefix("mac-flight-updates-") || name == "mac-intro-failure" || ["density-1-home", "density-1-loading-b777", "density-0-planner"].contains(name) {
                    let width: CGFloat = releasePreview ? 1200 : 720
                    let size = NSSize(width: width, height: width * image.size.height / image.size.width)
                    let preview = NSImage(size: size)
                    preview.lockFocus()
                    image.draw(in: NSRect(origin: .zero, size: size))
                    preview.unlockFocus()
                    if let tiff = preview.tiffRepresentation,
                       let jpeg = NSBitmapImageRep(data: tiff)?.representation(using: .jpeg, properties: [.compressionFactor: 0.55]) {
                        print("FLIGHTDECK_VISUAL \(name) \(jpeg.base64EncodedString())")
                    }
                }
                completion()
            } catch { fputs("Snapshot \(name): \(error)\n", stderr); exit(1) }
        }
    }
    private func verifyStartup() {
        do {
            let root = URL(fileURLWithPath: FileManager.default.currentDirectoryPath)
            let script = try String(contentsOf: root.appendingPathComponent("tests/intro-check.js"), encoding: .utf8)
            webView.callAsyncJavaScript(script + "\nreturn await verifyStartupAnimation();", arguments: [:], in: nil, in: .page) { result in
                switch result {
                case .failure(let error): fputs("\(error)\n", stderr); exit(1)
                case .success(let value):
                    print(value)
                    self.captureTestSnapshot("mac-startup") {
                        self.webView.callAsyncJavaScript(script + "\nreturn await verifyStartupCompletion();", arguments: [:], in: nil, in: .page) { result in
                            switch result {
                            case .failure(let error): fputs("\(error)\n", stderr); exit(1)
                            case .success(let value): print(value); self.runSelfTests()
                            }
                        }
                    }
                }
            }
        } catch { fputs("\(error)\n", stderr); exit(1) }
    }
    private func runSelfTests() {
        var fixture = "null"
        if let path = ProcessInfo.processInfo.environment["FLIGHTDECK_SELF_TEST_FIXTURE"],
           let raw = try? Data(contentsOf: URL(fileURLWithPath: path)),
           let json = try? JSONSerialization.jsonObject(with: raw),
           let encoded = try? JSONSerialization.data(withJSONObject: json),
           let serialized = String(data: encoded, encoding: .utf8) {
            fixture = serialized
        }
        webView.evaluateJavaScript("""
        (() => {
          const check = (condition, name) => { if (!condition) throw Error(name); };
          check(data.airports.length === 0 && data.flights.length === 0 && preferences().profileName === '', 'empty installation');
          check(!byId('accessGate').hidden && document.querySelector('.shell').hidden, 'initial authorization gate');
          check(!byId('openDemo'), 'demo mode removed');
          data.workspaceUnlocked=true;
          render();
          check(!byId('accessGate').hidden, 'saved unlock flag cannot bypass sign-in');
          cloudSession={user:{id:'test-user',email:'test@example.com'},expiresAt:Date.now()+3600000};
          render();
          check(document.querySelector('h1').textContent === 'Главная', 'initial view');
          const current={id:'active-test',number:'FD 100',tail:fleet[0].tail,dep:'UUEE',arr:'USPP',
            status:'Идет посадка',date:dateUTC(),std:'11:00',sta:'14:00',
            stages:{fuel:new Date().toISOString(),bags:new Date().toISOString(),board:new Date().toISOString()}};
          data.flights.push(current);
          tail=current.tail; selected=current.id; page='center'; render();
          check(document.querySelector('[data-next-flight]'), 'quick status button');
          const previousStatus = current.status;
          const preparationBefore = JSON.stringify(current.stages);
          document.querySelector('[data-next-flight]').click();
          check(current.status === nextStatus[previousStatus], 'advance active flight once');
          check(JSON.stringify(current.stages) === preparationBefore, 'changing status leaves existing preparation times');
          document.querySelector('[data-page=center]').click();
          const stage = document.querySelector('[data-next-stage]');
          check(stage?.dataset.nextStage === 'close', 'preparation button suggests unrecorded stage');
          stage.click();
          check(Number.isFinite(Date.parse(current.stages.close)), 'preparation button records stage time');
          check(displayDate('2026-11-20') === '20.11.2026' && parseDisplayDate('29.02.2024') === '2024-02-29' &&
                parseDisplayDate('29.02.2026') === '', 'fixed date format and leap year');
          const corrected = {status:'Выполнен',date:'2026-11-23',std:'22:00',sta:'00:30',
            atd:'22:08',ata:'00:38',atdDate:'2026-11-23',ataDate:'2026-11-24',actualMinutes:150};
          const other = {...corrected,status:'Запланирован',date:'2026-11-25',std:'09:00'};
          const nearest = {...other,date:'2026-11-24',std:'08:00'};
          const now = clockOn('2026-11-24','02:00');
          check(dashboardFlight([other,corrected,nearest],now).flight===nearest, 'closest scheduled flight');
          check(dashboardFlight([other,corrected,current],now).flight===current, 'active flight takes priority');
          data.flights.push({...current,...other,id:'next-test',date:'2099-01-01'});
          page='home'; render();
          check(document.querySelector('.flight-summary-number').textContent.includes('FD 100'), 'dashboard displays active flight');
          changeFlightStatus(current,'Выполнен');
          check(document.querySelector('#flightTrack').dataset.flightId==='next-test', 'dashboard switches after completion');
          changeFlightStatus(current,'Подготовка');
          check(document.querySelector('#flightTrack').dataset.flightId===current.id, 'dashboard switches after status rollback');

          check(dashboardFlight([{...nearest,status:'Отменен'},corrected],now).flight===corrected,'completed flight fallback');
          check(setFlightStatus(corrected,'Запланирован') && journalStatus(corrected)==='Запланирован' &&
            !corrected.atd && !corrected.ata && !corrected.atdDate && !corrected.ataDate &&
            corrected.actualMinutes===null && !legFlown(corrected) && !delayBadge(corrected), 'corrected status clears stale completion');
          Object.assign(current,{status:'Вылетел',date:'2026-11-27',std:'23:00',sta:'01:00',atd:'23:45',atdDate:'2026-11-27',ata:'',ataDate:''});
          editFlight(current);
          const actualEditor=byId('editForm');
          check(!actualEditor.elements.pax && !actualEditor.elements.std, 'actual editor keeps schedule and loading read-only');
          actualEditor.elements.atdLocal.value='03:45';
          actualEditor.elements.atdLocal.dispatchEvent(new Event('input',{bubbles:true}));
          check(actualEditor.elements.atd.value==='00:45' && actualEditor.elements.atdDate.value==='28.11.2026','actual local/UTC date rollover');
          actualEditor.requestSubmit();
          check(current.std==='23:00' && current.atd==='00:45','actual editing preserves original schedule');
          for(const [key] of stages){
            editStage(key);
            const stageEditor=byId('stageForm');
            stageEditor.elements.localDate.value='28.11.2026';
            stageEditor.elements.localTime.value='02:30';
            stageEditor.elements.localTime.dispatchEvent(new Event('input',{bubbles:true}));
            check(stageEditor.elements.date.value==='27.11.2026' && stageEditor.elements.time.value==='23:30','stage local to UTC rollover');
            stageEditor.requestSubmit();
            check(current.stages[key]==='2026-11-27T23:30:00Z','stage remains UTC in journal');
          }
          confirmCollectionClear('flights');
          check(byId('confirmCollectionClear').disabled && !byId('clearConsent').checked,'clearing requires explicit consent');
          byId('confirmCollectionClear').click();
          check(data.flights.includes(current),'unconfirmed clearing leaves flights');
          byId('dialog').close();
          data.flights.length=0;
          check(validBackup(data), 'empty backup');
          applyCloudCopy({airports: [], flights: [], profileName: ''});
          document.querySelector('[data-page=pilot]').click();
          check(byId('cloudLogout') && !document.querySelector('[data-action=clear-journal]'), 'profile actions');
          document.querySelector('[data-action=settings]').click();
          const settings = byId('dialog');
          check(settings.querySelectorAll('input[name=themePreference]').length===5 && settings.querySelector('[data-action=clear-journal]'), 'settings actions and themes');
          check(settings.querySelector('[data-action=update]')?.closest('.settings-list-section')?.querySelector('h3')?.textContent==='Обновления', 'separate update settings');
          settings.close();
          document.querySelector('[data-action=profile-name]').click();
          const profileForm = byId('profileNameForm');
          profileForm.elements.profileName.value = 'Тестовый пилот';
          profileForm.requestSubmit();
          check(preferences().profileName === 'Тестовый пилот', 'editable profile');
          const notes=document.createElement('div');
          renderReleaseNotes(notes,'<ul><li>Изменение &amp; исправление</li></ul>');
          check(notes.querySelector('ul li')?.textContent==='Изменение & исправление','HTML release notes');
          renderReleaseNotes(notes,'- Первый пункт\\n- Второй пункт');
          check(notes.querySelectorAll('ul li').length===2,'Markdown release notes');
          document.querySelector('[data-page=airports]').click();
          document.querySelector('[data-action=add-airport]').click();
          const airportForm = document.querySelector('#airportForm');
          airportForm.elements.icao.value = 'TEST';
          airportForm.elements.cityRu.value = 'Тестовый город';
          airportForm.elements.nameRu.value = 'Тестовый аэропорт';
          airportForm.elements.developer.value = 'Test Studio';
          airportForm.elements.version.value = '1.2';
          airportForm.requestSubmit();
          check(airport('TEST')?.developer === 'Test Studio' && airport('TEST')?.version === '1.2', 'airport scenery details');
          check(!document.querySelector('.airport-preview :is(input,textarea)'), 'airport preview is read-only');
          document.querySelector('[data-airport-card="TEST"]').click();
          const airportCard = byId('airportCardForm');
          check(airportCard.querySelector('[readonly]'), 'airport card IATA is read-only');
          airportCard.elements.version.value = '1.3';
          airportCard.elements.hubLevel.value='1';
          airportCard.requestSubmit();
          check(airport('TEST').version === '1.3' && airport('TEST').hubLevel===1, 'airport details and hub persisted');
          document.querySelector('[data-action=new]').click();
          check(document.querySelector('#main[data-page=planner] .flight-editor-footer button[type=submit]'), 'flight editor page');
          const editor = byId('editForm');
          check(editor.elements.atd.disabled && editor.elements.ataDate.disabled && !editor.elements.note, 'scheduled flight skips actual times and note');
          const routeHeader=editor.querySelector('.planner-route-header');
          check(routeHeader.firstElementChild.querySelector('[data-utc-time]').textContent.endsWith(' UTC'), 'route UTC clock line');
          check(routeHeader.firstElementChild.querySelector('[data-utc-date]').textContent===displayDate(dateUTC()), 'route UTC date line');
          for(const aircraft of fleet){
            const model=document.createElement('div');
            model.innerHTML=plannerSeatMap(aircraft);
            check(model.querySelectorAll('.seat-bank i:not(.seat-gap)').length===capacity(aircraft),'cabin capacity '+aircraft.short);
            model.innerHTML=fleetCabinDiagram(aircraft);
            check(model.querySelectorAll('.cabin-seat-shape').length===capacity(aircraft)&&!model.querySelector('text'),'fleet cabin diagram '+aircraft.short);
          }
          check(plannerSeatMap(fleet[0]).includes('data-cabin="business"') && !plannerSeatMap(fleet[0]).includes('data-cabin="comfort"'), 'A321 classes');

          const enter = (form, name, value) => {
            form.elements[name].value = value;
            form.elements[name].dispatchEvent(new Event('input', {bubbles:true}));
          };
          enter(editor,'flightCode','afl');
          check(editor.elements.flightCode.value==='AFL' && editor.elements.airline.value==='Аэрофлот', 'ICAO airline lookup');
          enter(editor,'airline','Aeroflot test');
          enter(editor,'number','002s');
          check(editor.elements.number.value === '002S' && editor.elements.airline.value==='Aeroflot test', 'flight number and airline override');
          enter(editor,'date','23.11.2026');
          enter(editor,'dep','UUEE');
          enter(editor,'arr','ULLI');
          enter(editor,'std','2335');
          check(editor.elements.std.value === '23:35' && editor.elements.localDeparture.value==='02:35', 'UTC to local next day');
          enter(editor,'localArrival','0420');
          check(editor.elements.sta.value==='01:20' && editor.elements.staDate.value==='24.11.2026', 'local to UTC and midnight rollover');
          check(byId('scheduledDuration').textContent.includes('45'), 'planned flight duration');
          enter(editor,'staDate','25.11.2026');
          check(flightTimes({date:'2026-11-23',std:'23:35',sta:'01:20',staDate:'2026-11-25'}).scheduledArrival===clockOn('2026-11-25','01:20'), 'explicit arrival date');
          editor.querySelector('[data-action=pick-date]').click();
          const calendar = document.querySelector('dialog.calendar-popover');
          const bounds = calendar.getBoundingClientRect();
          check(calendar.open && bounds.width > 0 && bounds.right <= innerWidth && bounds.bottom <= innerHeight, 'calendar fits viewport above form');
          calendar.lastElementChild.click();
          check(!calendar.isConnected && editor.isConnected && editor.elements.date.value===displayDate(dateUTC()), 'Today selects the current date and leaves the editor open');
          closeFlightPlanner();
          const diversion = {id:'diversion-test',number:'TEST',tail:fleet[0].tail,dep:'UUEE',arr:'USPP',diversionAirport:'USSS',
            status:'Уход на запасной',date:'2026-11-20',std:'21:00',sta:'23:55',atd:'21:15',ata:'23:40'};
          data.flights.push(diversion);
          const diversionSummary = flightRouteSummary(diversion);
          check(routeProgress(diversion)===100 && awaitingContinuation(diversion) && diversionSummary.includes('USSS'), 'landed at the alternate');
          editContinuation(diversion);
          const onward=byId('editForm');
          check(onward.elements.date.value==='20.11.2026' && onward.elements.std.value==='23:55' && onward.elements.sta.value==='23:55', 'onward plan starts at the original planned arrival');
          closeFlightPlanner();
          check(appendContinuation(diversion,{dep:'USSS',arr:'USPP',date:diversion.date,std:'23:55',sta:'23:55',type:'Регулярный'}), 'one nested onward flight');
          Object.assign(diversion.continuation,{status:'Выполнен',ata:'01:45',ataDate:'2026-11-21'});
          check(routeProgress(diversion)===100 && flown(diversion), 'final destination reached');
          check(completedRoutes([diversion]).routes[0].codes.join('/') === 'USPP/UUEE', 'map retains scheduled endpoints');
          document.querySelector('[data-page=journal]').click();
          const linkedGroup=document.querySelector('.flight-board tbody.board-linked');
          const groupActions=linkedGroup?.querySelectorAll('button[data-flight]');
          check(linkedGroup?.rows.length===2 && linkedGroup.querySelector('.board-original del')?.textContent===airportCity(diversion.arr) &&
                groupActions?.length===1 && groupActions[0].dataset.flight===diversion.id, 'grouped legs and original destination');
          const board=document.querySelector('.board-panel');
          check(board.scrollWidth<=board.clientWidth+1, 'logbook fits viewport');
          document.querySelector('[data-page=pilot]').click();
          check([...document.querySelectorAll('.profile-metrics .metric')].some(e=>e.querySelector('small').textContent==='Посадки' &&
                e.querySelector('strong').textContent==='2'), 'alternate and onward both count as landings');
          check(byId('profilePhotoInput') && document.querySelector('[data-action=pick-profile-photo]'), 'profile photo picker available');
          document.querySelector('[data-page=home]').click();
          const bar = document.querySelector('.activity-bars button');
          bar.dispatchEvent(new MouseEvent('pointerover', {bubbles:true}));
          check(bar.classList.contains('active') && document.querySelector('.activity-tooltip.visible')?.textContent.includes('Рейсов:'), 'activity tooltip highlights day');
          data.flights.pop();
          const fixture = \(fixture);
          if (!fixture) return 'PASS: calendar, numeric time, linked diversion, landing count, direct map, profile and activity';
          check(validBackup(fixture), 'legacy backup format');
          data = migrateDiversion(fixture);
          airportCode = '';
          pickTail(tail);
          render();
          check(capacity(fleet[2]) === 402 && fleet[2].stands === fleet[1].stands, '777');
          check(stands('UUEE').some(s => s.includes('118')), 'standing range');
          const sample = {...flight(), date:'2026-02-07', std:'09:10', status:'Идет посадка',
            stages:{board:'2026-02-07T08:47:00Z'}};
          check(forecast(sample).includes('09:17 UTC · +7 мин'), 'delay prediction');
          check(validBackup(data), 'backup format');
          check(summaryFlights().length===48 && flightStats(summaryFlights()).minutes===9007, 'A321 PDF total');
          check(data.flights.filter(f=>f.demo).length===8, 'legacy demo flights kept in storage');
          const diverted = data.flights.find(f=>f.number==='SU 1485');
          check(continuationLeg(diverted)?.number==='SU 1485' && arrivalDelay(diverted)===195, 'linked diversion');
          document.querySelector('[data-page=journal]').click();
          check(document.querySelector('.flight-board') && document.querySelector('#typeFilter'), 'flight board');
          check(data.airports.every(a=>/^[A-Z]{3}$/.test(a.iata)), 'IATA catalog');
          check(arrivalDelay({date:'2026-02-07',std:'23:50',sta:'03:45',atd:'00:01',ata:'04:01'})===16,'late overnight arrival');
          check(arrivalDelay({date:'2026-02-07',std:'23:50',sta:'03:45',atd:'23:53',ata:'03:40'})===-5,'early overnight arrival');
          check(stands('ZJSY').includes('Любая стоянка'), 'unrestricted stands');
          document.querySelector('[data-page=fleet]').click();
          check(document.querySelectorAll('.aircraft-art').length===1,'fleet artwork');
          document.querySelector('[data-slide-focus=next]').click();
          check(document.querySelector('.fleet-slide h2').textContent.includes('A350'),'carousel next');
          document.querySelector('[data-aircraft="RA-73155"]').click();
          check(document.querySelector('h1').textContent==='RA-73155','aircraft detail');
          document.querySelector('[data-page=pilot]').click();
          check(document.querySelector('[data-action=profile-name]'),'pilot logbook');
          document.querySelector('[data-page=journal]').click();
          check(document.querySelectorAll('.arrival-late').length>0,'journal late styling');
          document.querySelector('[data-page=airports]').click();
          check(document.querySelectorAll('[data-airport]').length === 9 && filteredAirports().every(isDomestic), 'airport UI');
          check(data.airports.every(a=>airportPhotos[a.icao]?.url), 'airport photo catalog');
          const country = document.querySelector('#airportCountry');
          country.value = 'TR';
          country.dispatchEvent(new Event('change', {bubbles:true}));
          check(filteredAirports().length > 0 && filteredAirports().every(a=>airportCountry(a)==='TR'), 'country filter');
          check(document.querySelector('.airport-photo img') !== null, 'airport photo markup');
          document.querySelector('[data-tail="RA-73132"]').click();
          document.querySelector('[data-action=new]').click();
          const form = document.querySelector('#editForm');
          enter(form,'flightCode','AFL');
          enter(form,'number','1201');
          enter(form,'dep','UUEE');
          enter(form,'arr','URSS');
          enter(form,'std','23:50');
          enter(form,'sta','03:45');
          byId('plannerNext').click();
          form.elements.pax.value = '386';
          form.elements.pax.dispatchEvent(new Event('input', {bubbles:true}));
          byId('plannerNext').click();
          form.requestSubmit();
          check(flight()?.tail === 'RA-73132' && flight().pax === 386, 'add 777 flight');
          if(byId('dialog').open)byId('dialog').close();
          check(document.querySelector('main .day-offset')?.textContent==='+1', 'midnight rollover');
          const parking = document.querySelector('[data-stand=depStand]');
          check(parking.options.length > 1, '777 parking');
          parking.selectedIndex = 1;
          parking.dispatchEvent(new Event('change', {bubbles:true}));
          check(flight().depStand === parking.value, 'stand selection');
          const snapshot = JSON.stringify(cloudSnapshot());
          const chooseLanguage = languages => {
            window.flightDeckSystemLanguages = languages;
            window.dispatchEvent(new Event('languagechange'));
          };
          chooseLanguage(['en']);
          check(document.documentElement.lang === 'en' && document.querySelector('h1').textContent === 'Flight center', 'English flight center');
          check(document.querySelector('#status option').textContent === 'Scheduled' &&
                document.querySelector('#status option').value === 'Запланирован', 'English label, canonical value');
          document.querySelector('[data-page=journal]').click();
          check(document.querySelector('h1').textContent === 'Logbook' && document.querySelector('.flight-board').textContent.includes('Completed'), 'English logbook');
          document.querySelector('[data-page=airports]').click();
          check(document.querySelector('h1').textContent === 'Airports' && countryName('RU') === 'Russia', 'English airports');
          chooseLanguage(['fr-FR', 'ru-RU']);
          check(document.documentElement.lang === 'ru' && document.querySelector('h1').textContent === 'Аэропорты', 'system language');
          chooseLanguage(['fr-FR']);
          check(document.documentElement.lang === 'en', 'fallback language');
          chooseLanguage(['ru']);
          check(JSON.stringify(cloudSnapshot()) === snapshot, 'language leaves journal intact');
          return 'PASS: flight editing, journal, airports and language selection';
        })()
        """) { result, error in
            if let error { fputs("\(error)\n", stderr); exit(1) }
            print(result ?? "No test result")
            guard result != nil else { exit(1) }
            self.verifyFlightUpdates()
        }
    }
    private func verifyFlightUpdates(_ index: Int = 0) {
        guard index < 2 else { verifyLayout(); return }
        window.contentMinSize = .zero
        window.contentMaxSize = NSSize(width: 2000, height: 1400)
        window.setContentSize(NSSize(width: index == 0 ? 960 : 1500, height: index == 0 ? 700 : 900))
        do {
            let root = URL(fileURLWithPath: FileManager.default.currentDirectoryPath)
            let script = try String(contentsOf: root.appendingPathComponent("tests/flight-updates-check.js"), encoding: .utf8)
            webView.callAsyncJavaScript(script + "\nreturn await verifyFlightUpdates(language);", arguments: ["language": index == 0 ? "ru" : "en"], in: nil, in: .page) { result in
                switch result {
                case .failure(let error): fputs("\(error)\n", stderr); self.captureTestSnapshot("mac-flight-updates-failure") { exit(1) }
                case .success(let value):
                    print(value)
                    self.captureFlightUpdateViews(index)

                }
            }
        } catch { fputs("\(error)\n", stderr); exit(1) }
    }

    private func captureFlightUpdateViews(_ sizeIndex: Int, _ viewIndex: Int = 0) {
        let views = ["home", "empty", "planner", "loading", "loading-a350", "loading-b777", "fuel", "fleet", "fleet-a350", "fleet-b777", "profile", "catalog", "prompt", "weather"]
        guard viewIndex < views.count else {
            webView.evaluateJavaScript("restoreFlightUpdateFixture()") { _, _ in self.verifyFlightUpdates(sizeIndex + 1) }
            return
        }
        webView.callAsyncJavaScript("captureFlightUpdateView(view); await new Promise(resolve => setTimeout(resolve, 450)); return true;", arguments: ["view": views[viewIndex]], in: nil, in: .page) { result in
            if case .failure(let error) = result { fputs("\(error)\n", stderr); exit(1) }
            self.captureTestSnapshot("mac-flight-updates-\(views[viewIndex])-\(sizeIndex)") { self.captureFlightUpdateViews(sizeIndex, viewIndex + 1) }
        }
    }

    private func verifyLayout(_ index: Int = 0) {
        if index == 0 { window.orderFrontRegardless() }
        let themes = ["morning", "day", "evening", "night"]
        guard index < 8 else {
            if ProcessInfo.processInfo.environment["FLIGHTDECK_EXPECT_MAPS"] == "1" { verifyBuiltMaps() }
            else { verifyNativeControls() }
            return
        }
        let width = index < 4 ? 960 : 1500
        print("CHECK: layout \(themes[index % 4]) at \(width)px")
        window.contentMinSize = .zero
        window.contentMaxSize = NSSize(width: 2000, height: 1400)
        window.setContentSize(NSSize(width: width, height: index < 4 ? 700 : 900))
        let root = URL(fileURLWithPath: FileManager.default.currentDirectoryPath)
        do {
            let script = try String(contentsOf: root.appendingPathComponent("tests/layout-check.js"), encoding: .utf8)
            let intro = try String(contentsOf: root.appendingPathComponent("tests/intro-check.js"), encoding: .utf8)
            let safety = try String(contentsOf: root.appendingPathComponent("tests/p1-check.js"), encoding: .utf8)
            webView.callAsyncJavaScript(script + intro + safety + "\nconst result = await verifyFlightLayout(theme, captureIndex); restoreFlightLayoutFixture(); const intro = await verifyIntroExperience(tourStep, language); if (safetyCheck) { restoreIntroFixture(); return result + '; ' + intro + '; ' + await verifyP1Scenarios(capture, language); } return result + '; ' + intro;", arguments: ["theme": themes[index % 4], "captureIndex": [0, 1, 2, 6][index % 4], "tourStep": index % 5, "language": index % 2 == 0 ? "ru" : "en", "safetyCheck": index == 0 || index == 5, "capture": index == 0 ? "undo" : "cloud"], in: nil, in: .page) { result in
                switch result {
                case .failure(let error): fputs("\(error)\n", stderr); self.captureTestSnapshot("mac-intro-failure") { exit(1) }
                case .success(let value):
                    print(value)
                    self.captureTestSnapshot("mac-intro-\(index)-\(width)") {
                        self.webView.evaluateJavaScript(index == 0 || index == 5 ? "restoreP1Fixture()" : "restoreIntroFixture()") { _, error in
                            if let error { fputs("\(error)\n", stderr); exit(1) }
                            if index == 7 {
                                self.webView.callAsyncJavaScript("page='pilot';render();document.querySelector('.achievement-grid').scrollIntoView({block:'center'});await new Promise(resolve=>setTimeout(resolve,400));return true;", arguments: [:], in: nil, in: .page) { result in
                                    if case .failure(let error) = result { fputs("\(error)\n", stderr); exit(1) }
                                    self.captureTestSnapshot("mac-achievement-row") { self.verifyLayout(index + 1) }
                                }
                            } else { self.verifyLayout(index + 1) }
                        }
                    }
                }
            }
        } catch { fputs("\(error)\n", stderr); exit(1) }
    }
    private func verifyNativeControls() {
        if !draftPersistenceChecked {
            draftPersistenceChecked = true
            webView.evaluateJavaScript("""
            (()=>{if(byId('dialog').open)byId('dialog').close();queueCloudSync=()=>{};cloudSession={user:{id:'draft-disk-test'},expiresAt:Date.now()+3600000};journalOwner='draft-disk-test';data={airports:[{icao:'UUEE',timezone:'Europe/Moscow'},{icao:'ULLI',timezone:'Europe/Moscow'}],flights:[]};tail=fleet[0].tail;editFlight(null,false,{dep:'UUEE',arr:'ULLI',date:'2027-01-01',std:'10:00',sta:'11:00'});const form=byId('editForm');form.restorePlanningStep(2);form.elements.pax.value='7';form.elements.baggageKg.value='140';form.elements.cargoKg.value='14';savePlannerDraft(form);return JSON.stringify({...data,journalOwner});})()
            """) { value, error in
                guard error == nil, let state = value as? String else { fputs("Draft serialization failed\n", stderr); exit(1) }
                do {
                    let file = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".json")
                    try Data(state.utf8).write(to: file, options: .atomic)
                    let restored = try String(contentsOf: file, encoding: .utf8)
                    try FileManager.default.removeItem(at: file)
                    self.draftProbe = DraftReloadProbe(state: restored) {
                        self.draftProbe = nil
                        self.verifyNativeControls()
                    }
                } catch { fputs("\(error)\n", stderr); exit(1) }
            }
            return
        }
        for size in [NSSize(width: 960, height: 760), NSSize(width: 1500, height: 900)] {
            window.setContentSize(size)
            for scale in [1.0, 1.25, 2.0] {
                webView.pageZoom = scale
                for kind in [NSWindow.ButtonType.closeButton, .miniaturizeButton, .zoomButton] {
                    guard let control = window.standardWindowButton(kind), let parent = control.superview,
                          parent.bounds.contains(control.frame), control.isEnabled else {
                        fputs("Native caption button outside its hit-test parent\n", stderr); exit(1)
                    }
                }
            }
        }
        webView.pageZoom = 1
        lockWindowedSize()
        nativeControlsFrame = window.frame
        nativeControlsTest = true
        window.toggleFullScreen(nil)
    }
    private func finishNativeControlsTest() {
        nativeControlsTest = false
        guard abs(window.frame.width - nativeControlsFrame.width) < 2,
              abs(window.frame.height - nativeControlsFrame.height) < 2 else {
            fputs("Fullscreen did not restore window bounds\n", stderr); exit(1)
        }
        window.performMiniaturize(nil)
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) {
            guard self.window.isMiniaturized else { fputs("Native minimize failed\n", stderr); exit(1) }
            self.window.deminiaturize(nil)
            print("PASS: native caption bounds at two window sizes and three UI scales, fullscreen restoration, minimize/restore and close")
            self.window.performClose(nil)
            self.applicationDidChangeScreenParameters(Notification(name: NSApplication.didChangeScreenParametersNotification))
            print("PASS: screen updates after window close are safely ignored")
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { exit(0) }
        }
    }

    private func verifyBuiltMaps() {
        webView.callAsyncJavaScript("""
        if (!tilesKey) throw new Error('Missing map configuration in the built application');
        data.airports=[{icao:'UUEE',name:'Test departure',hubLevel:1},{icao:'USPP',name:'Test arrival',hubLevel:2}];
        data.flights=[{id:'map-check',tail:fleet[0].tail,number:'TEST',dep:'UUEE',arr:'USPP',
          date:'2026-11-27',std:'09:00',sta:'11:00',atd:'09:00',ata:'11:00',status:'Выполнен'}];
        for (const section of ['pilot','airports']) {
          page=section;airportCode='UUEE';airportCountryFilter='RU';render();
          const deadline=Date.now()+30000;
          while (!document.querySelector('#onlineMap.loaded .tile-map-pictures img')?.naturalWidth) {
            if (Date.now()>deadline) throw new Error('Basemap did not load in '+section);
            await new Promise(resolve=>setTimeout(resolve,100));
          }
          const pictures=document.querySelector('.tile-map-pictures');
          if (!getComputedStyle(pictures).filter.includes('invert')) throw new Error('Basemap is not dark');
          if (getComputedStyle(document.querySelector('.tile-map-credit')).filter!=='none') throw new Error('Map credit was altered');
          document.querySelector('[data-tile-airport="UUEE"]').click();
          if (section==='airports') {
            if (!document.querySelector('main[data-page="airport"] #airportCardForm') || byId('dialog').open)
              throw new Error('Airport marker did not open its page');
            closeAirportPage();
          }
        }
        return 'PASS: live dark basemaps and marker actions in the built macOS application';
        """, arguments: [:], in: nil, in: .page) { result in
            switch result {
            case .success(let value): print(value); exit(0)
            case .failure(let error): fputs("\(error)\n", stderr); exit(1)
            }
        }
    }

}

@main
struct FlightDeckMain {
    @MainActor static func main() {
        if CommandLine.arguments.contains("--self-test") || CommandLine.arguments.contains("--ui-density-test") { setbuf(stdout, nil) }
        let app = NSApplication.shared
        let delegate = FlightDesk()
        app.delegate = delegate
        app.setActivationPolicy(CommandLine.arguments.contains("--self-test") ? .accessory : .regular)
        app.run()
    }
}
