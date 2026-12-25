// Dev tool: runs the web build in WKWebView (the engine of ManufSim.app) and executes a script. No window is ever shown.
// Build:  swiftc -O scripts/dev/webkit-run.swift -o /tmp/webkit-run
// Run:    /tmp/webkit-run <web dir, e.g. dist> <script.js (async body)> <width> <height> <out dir> [#address]
// The script returns an object: strings that are data URLs (canvas.toDataURL()) become <out dir>/<key>.png, the rest is printed.
// Console errors are in `window.__errors`. The view has no window, so WebKit draws nothing by itself: animation frames
// and resize observers run on a timer, and WebGL pictures are kept for toDataURL().
// The page is served from app://manufsim/ exactly like the app; the data store is non-persistent.
import Cocoa
import WebKit

/// Serves the bundled web build under app://manufsim/… (same origin as earlier versions, so saved settings survive).
final class BundleSchemeHandler: NSObject, WKURLSchemeHandler {
    private let root: URL

    init(root: URL) {
        self.root = root.standardizedFileURL.resolvingSymlinksInPath()
    }

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else {
            task.didFailWithError(URLError(.badURL))
            return
        }
        var path = url.path
        if path.isEmpty || path == "/" { path = "/index.html" }
        let file = root.appendingPathComponent(String(path.dropFirst())).standardizedFileURL.resolvingSymlinksInPath()
        if file.path.hasPrefix(root.path + "/"), let data = try? Data(contentsOf: file) {
            respond(task, url: url, status: 200, type: Self.mimeType(file.pathExtension), data: data)
        } else {
            respond(task, url: url, status: 404, type: "text/plain; charset=utf-8", data: Data("Not found".utf8))
        }
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}

    private func respond(_ task: WKURLSchemeTask, url: URL, status: Int, type: String, data: Data) {
        let headers = [
            "Content-Type": type,
            "Content-Length": String(data.count),
            "Cache-Control": "no-cache",
            "Access-Control-Allow-Origin": "*",
        ]
        guard let response = HTTPURLResponse(url: url, statusCode: status, httpVersion: "HTTP/1.1", headerFields: headers) else {
            task.didFailWithError(URLError(.cannotParseResponse))
            return
        }
        task.didReceive(response)
        task.didReceive(data)
        task.didFinish()
    }

    static func mimeType(_ ext: String) -> String {
        switch ext.lowercased() {
        case "html", "htm": return "text/html; charset=utf-8"
        case "js", "mjs": return "text/javascript; charset=utf-8"
        case "css": return "text/css; charset=utf-8"
        case "json", "map": return "application/json; charset=utf-8"
        case "svg": return "image/svg+xml"
        case "png": return "image/png"
        case "jpg", "jpeg": return "image/jpeg"
        case "ico": return "image/x-icon"
        case "woff2": return "font/woff2"
        case "woff": return "font/woff"
        case "ttf": return "font/ttf"
        case "otf": return "font/otf"
        default: return "application/octet-stream"
        }
    }
}

let a = CommandLine.arguments
guard a.count > 5 else { print("usage: webkit-run <web dir> <script.js> <width> <height> <out dir>"); exit(1) }
let app = NSApplication.shared
app.setActivationPolicy(.prohibited) // no Dock icon, no window, never in front
let cfg = WKWebViewConfiguration()
cfg.websiteDataStore = .nonPersistent()
cfg.setURLSchemeHandler(BundleSchemeHandler(root: URL(fileURLWithPath: a[1], isDirectory: true)), forURLScheme: "app")
let prelude = """
window.__errors = [];
const keep = console.error;
console.error = (...x) => { window.__errors.push(x.map(String).join(' ').slice(0, 600)); keep(...x); };
window.addEventListener('error', (e) => window.__errors.push('uncaught ' + e.message));
window.addEventListener('unhandledrejection', (e) => window.__errors.push('rejected ' + e.reason));
window.requestAnimationFrame = (f) => setTimeout(() => f(performance.now()), 16);
window.cancelAnimationFrame = (i) => clearTimeout(i);
window.ResizeObserver = class {
  constructor(f) { this.f = f; this.m = new Map(); this.t = setInterval(() => this.look(), 60); }
  observe(el) { this.m.set(el, ''); }
  unobserve(el) { this.m.delete(el); }
  disconnect() { clearInterval(this.t); this.m.clear(); }
  look() {
    const list = [];
    for (const [target, old] of this.m) {
      const r = target.getBoundingClientRect(); const now = r.width + 'x' + r.height;
      if (now !== old) { this.m.set(target, now); list.push({ target, contentRect: r }); }
    }
    if (list.length) this.f(list, this);
  }
};
const get = HTMLCanvasElement.prototype.getContext;
HTMLCanvasElement.prototype.getContext = function (kind, o) { return get.call(this, kind, /webgl/.test(kind) ? { ...o, preserveDrawingBuffer: true } : o); };
"""
cfg.userContentController.addUserScript(WKUserScript(source: prelude, injectionTime: .atDocumentStart, forMainFrameOnly: true))
let wv = WKWebView(frame: NSRect(x: 0, y: 0, width: Double(a[3])!, height: Double(a[4])!), configuration: cfg)
let js = try! String(contentsOfFile: a[2], encoding: .utf8)

final class Runner: NSObject, WKNavigationDelegate {
    func webView(_ w: WKWebView, didFinish n: WKNavigation!) {
        w.callAsyncJavaScript(js, arguments: [:], in: nil, in: .page) { r in
            switch r {
            case .failure(let e): print("ERR", e); exit(1)
            case .success(let v):
                for (key, value) in (v as? [String: Any] ?? ["result": v ?? "nil"]).sorted(by: { $0.key < $1.key }) {
                    if let s = value as? String, s.hasPrefix("data:image/png;base64,"), let d = Data(base64Encoded: String(s.dropFirst(22))) {
                        let file = URL(fileURLWithPath: a[5], isDirectory: true).appendingPathComponent(key + ".png")
                        try? d.write(to: file)
                        print(file.path, d.count)
                    } else { print(key, "=", value) }
                }
                exit(0)
            }
        }
    }
}
let runner = Runner()
wv.navigationDelegate = runner
wv.load(URLRequest(url: URL(string: "app://manufsim/index.html" + (a.count > 6 ? a[6] : ""))!))
DispatchQueue.main.asyncAfter(deadline: .now() + 90) { print("ERR no answer after 90 s"); exit(1) }
app.run()
