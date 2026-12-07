import Cocoa

let S: CGFloat = 1024
let cs = CGColorSpace(name: CGColorSpace.displayP3)!

func color(_ r: CGFloat, _ g: CGFloat, _ b: CGFloat, _ a: CGFloat = 1) -> CGColor {
    CGColor(colorSpace: cs, components: [r, g, b, a])!
}
func gradient(_ stops: [(CGColor, CGFloat)]) -> CGGradient {
    CGGradient(colorsSpace: cs, colors: stops.map { $0.0 } as CFArray, locations: stops.map { $0.1 })!
}
// Continuous-corner (superellipse) squircle like the macOS icon grid.
func squircle(_ r: CGRect, n: CGFloat = 5) -> CGPath {
    let p = CGMutablePath()
    let a = r.width / 2, b = r.height / 2, cx = r.midX, cy = r.midY
    for i in 0...360 {
        let t = CGFloat(i) / 360 * 2 * .pi
        let c = cos(t), s = sin(t)
        let x = cx + a * (c < 0 ? -1 : 1) * pow(abs(c), 2 / n)
        let y = cy + b * (s < 0 ? -1 : 1) * pow(abs(s), 2 / n)
        i == 0 ? p.move(to: CGPoint(x: x, y: y)) : p.addLine(to: CGPoint(x: x, y: y))
    }
    p.closeSubpath(); return p
}
func shield(_ r: CGRect) -> CGPath {
    let p = CGMutablePath()
    let x = r.minX, y = r.minY, w = r.width, h = r.height
    p.move(to: CGPoint(x: x + w * 0.5, y: y + h))
    p.addCurve(to: CGPoint(x: x + w, y: y + h * 0.80), control1: CGPoint(x: x + w * 0.66, y: y + h * 0.93), control2: CGPoint(x: x + w * 0.85, y: y + h * 0.84))
    p.addCurve(to: CGPoint(x: x + w * 0.5, y: y), control1: CGPoint(x: x + w * 1.0, y: y + h * 0.38), control2: CGPoint(x: x + w * 0.78, y: y + h * 0.12))
    p.addCurve(to: CGPoint(x: x, y: y + h * 0.80), control1: CGPoint(x: x + w * 0.22, y: y + h * 0.12), control2: CGPoint(x: x, y: y + h * 0.38))
    p.addCurve(to: CGPoint(x: x + w * 0.5, y: y + h), control1: CGPoint(x: x + w * 0.15, y: y + h * 0.84), control2: CGPoint(x: x + w * 0.34, y: y + h * 0.93))
    p.closeSubpath(); return p
}

func render(withBackground: Bool) -> CGImage {
    let ctx = CGContext(data: nil, width: Int(S), height: Int(S), bitsPerComponent: 8, bytesPerRow: 0, space: cs,
                        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    let body = CGRect(x: 100, y: 100, width: 824, height: 824)
    let bg = gradient([(color(0.36, 0.80, 1.0), 0), (color(0.05, 0.50, 1.0), 1)])
    let bgStart = CGPoint(x: 512, y: 924), bgEnd = CGPoint(x: 512, y: 100)

    // Shield: inset path stroked with a round join, so every corner is soft.
    let inset: CGFloat = 36
    let sh = shield(CGRect(x: 300 + inset, y: 238 + inset, width: 424 - 2 * inset, height: 548 - 2 * inset))
    let shBody = sh.copy(strokingWithWidth: inset * 2, lineCap: .round, lineJoin: .round, miterLimit: 10)

    if withBackground {
        ctx.saveGState()
        ctx.setShadow(offset: CGSize(width: 0, height: -10), blur: 22, color: color(0, 0, 0, 0.22))
        ctx.addPath(squircle(body)); ctx.setFillColor(color(0.05, 0.5, 1.0)); ctx.fillPath()
        ctx.restoreGState()
        ctx.saveGState()
        ctx.addPath(squircle(body)); ctx.clip()
        ctx.drawLinearGradient(bg, start: bgStart, end: bgEnd, options: [])
        ctx.restoreGState()
    }

    // Soft shield shadow
    ctx.saveGState()
    if withBackground { ctx.setShadow(offset: CGSize(width: 0, height: -12), blur: 30, color: color(0, 0.1, 0.5, 0.28)) }
    ctx.addPath(sh); ctx.addPath(shBody); ctx.setFillColor(color(1, 1, 1)); ctx.fillPath()
    ctx.restoreGState()

    // Shield fill: white to very pale blue
    ctx.saveGState()
    ctx.addPath(sh); ctx.addPath(shBody); ctx.clip()
    ctx.drawLinearGradient(gradient([(color(1, 1, 1), 0), (color(0.86, 0.94, 1.0), 1)]),
                           start: CGPoint(x: 512, y: 786), end: CGPoint(x: 512, y: 238), options: [])
    ctx.restoreGState()

    // Check as negative space: the background gradient shows through the shield.
    let ck = CGMutablePath()
    ck.move(to: CGPoint(x: 425, y: 520)); ck.addLine(to: CGPoint(x: 492, y: 453)); ck.addLine(to: CGPoint(x: 608, y: 590))
    let ckStroke = ck.copy(strokingWithWidth: 54, lineCap: .round, lineJoin: .round, miterLimit: 10)
    ctx.saveGState()
    ctx.addPath(ckStroke); ctx.clip()
    ctx.drawLinearGradient(bg, start: bgStart, end: bgEnd, options: [])
    ctx.restoreGState()
    return ctx.makeImage()!
}

func savePNG(_ img: CGImage, size: Int, to path: String) {
    let ctx = CGContext(data: nil, width: size, height: size, bitsPerComponent: 8, bytesPerRow: 0, space: cs,
                        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    ctx.interpolationQuality = .high
    ctx.draw(img, in: CGRect(x: 0, y: 0, width: size, height: size))
    let rep = NSBitmapImageRep(cgImage: ctx.makeImage()!)
    try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: path))
}

let full = render(withBackground: true)
let outDir = CommandLine.arguments[1]
let set = "\(outDir)/AppIcon.iconset"
try? FileManager.default.createDirectory(atPath: set, withIntermediateDirectories: true)
for base in [16, 32, 128, 256, 512] {
    savePNG(full, size: base, to: "\(set)/icon_\(base)x\(base).png")
    savePNG(full, size: base * 2, to: "\(set)/icon_\(base)x\(base)@2x.png")
}
for s in [48, 96, 128, 256, 512] { savePNG(full, size: s, to: "\(outDir)/icon-\(s).png") }
savePNG(full, size: 1024, to: "\(outDir)/icon-1024.png")
