import Cocoa
import SafariServices

let extID = "com.aniket.SafariShield.Extension"
let blockerID = "com.aniket.SafariShield.Blocker"
let app = NSApplication.shared

final class Delegate: NSObject, NSApplicationDelegate {
    var window: NSWindow!
    let status = NSTextField(wrappingLabelWithString: "Checking tracker blocker…")

    func applicationDidFinishLaunching(_ n: Notification) {
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 460, height: 260),
                          styleMask: [.titled, .closable], backing: .buffered, defer: false)
        window.title = "SAFARI Shield"
        let help = NSTextField(wrappingLabelWithString:
            "1. Safari ▸ Settings ▸ Extensions: tick \"SAFARI Shield\" (features) and \"SAFARI Shield Blocker\" (ad and tracker blocking).\n" +
            "2. First time: Safari ▸ Develop ▸ Allow Unsigned Extensions.\n" +
            "3. Safari ▸ Settings ▸ General: set new windows and tabs to \"Extension New Tab Page\".")
        let button = NSButton(title: "Open Safari Extension Settings", target: self, action: #selector(open))
        let stack = NSStackView(views: [help, status, button])
        stack.orientation = .vertical; stack.alignment = .leading; stack.spacing = 14
        stack.edgeInsets = NSEdgeInsets(top: 20, left: 20, bottom: 20, right: 20)
        window.contentView = stack
        window.center(); window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)

        SFContentBlockerManager.reloadContentBlocker(withIdentifier: blockerID) { error in
            DispatchQueue.main.async {
                if let error = error {
                    self.status.stringValue = "Tracker blocker: \(error.localizedDescription)"
                    fputs("BLOCKER_ERROR: \(error)\n", stderr)
                } else {
                    self.status.stringValue = "Tracker blocker rules loaded OK."
                    fputs("BLOCKER_OK\n", stderr)
                }
            }
        }
    }
    @objc func open() { SFSafariApplication.showPreferencesForExtension(withIdentifier: extID) { _ in } }
    func applicationShouldTerminateAfterLastWindowClosed(_ a: NSApplication) -> Bool { true }
}
let delegate = Delegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
