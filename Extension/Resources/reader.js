(() => {
  const api = typeof browser !== "undefined" ? browser : chrome;
  let hostEl = null;

  const KEEP = new Set(["P","H1","H2","H3","H4","UL","OL","LI","BLOCKQUOTE","PRE","CODE","EM","STRONG","B","I","A","IMG","FIGURE","FIGCAPTION","BR","HR","SUP","SUB"]);
  const SKIP = new Set(["SCRIPT","STYLE","NAV","ASIDE","FOOTER","FORM","IFRAME","BUTTON","NOSCRIPT","SVG","HEADER","INPUT","SELECT","TEXTAREA"]);
  const safeUrl = (u) => { try { const x = new URL(u, location.href); return /^https?:$/.test(x.protocol) ? x.href : null; } catch { return null; } };

  function score(el) {
    const ps = el.querySelectorAll("p");
    let text = 0;
    for (const p of ps) text += p.textContent.trim().length > 60 ? p.textContent.length : 0;
    const links = [...el.querySelectorAll("a")].reduce((n, a) => n + a.textContent.length, 0);
    return text - links * 0.8;
  }
  function findArticle() {
    const cands = [...document.querySelectorAll("article, main, [role='main'], .post, .entry-content, .article-body, .post-content, #content, section, div")];
    let best = null, bestScore = 0;
    for (const c of cands) { const s = score(c); if (s > bestScore) { best = c; bestScore = s; } }
    return bestScore > 300 ? best : null;
  }

  // Copy only whitelisted tags and attributes into the reader, so page code can never run in it.
  function sanitize(node, out) {
    for (const n of node.childNodes) {
      if (n.nodeType === 3) { out.appendChild(document.createTextNode(n.textContent)); continue; }
      if (n.nodeType !== 1 || SKIP.has(n.tagName.toUpperCase())) continue;
      const tag = n.tagName.toUpperCase();
      if (!KEEP.has(tag)) { sanitize(n, out); continue; }
      const el = document.createElement(tag.toLowerCase());
      if (tag === "A") { const h = safeUrl(n.getAttribute("href") || ""); if (h) { el.href = h; el.rel = "noopener noreferrer"; } }
      if (tag === "IMG") {
        const s = safeUrl(n.currentSrc || n.src || n.getAttribute("data-src") || "");
        if (!s) continue;
        el.src = s; el.alt = n.alt || "";
      }
      sanitize(n, el);
      if (tag !== "IMG" && tag !== "BR" && tag !== "HR" && !el.textContent.trim() && !el.querySelector("img")) continue;
      out.appendChild(el);
    }
  }

  const CSS = `
    :host { all: initial; }
    .wrap { position: fixed; inset: 0; z-index: 2147483647; overflow-y: auto; font-family: Georgia, "Iowan Old Style", serif; }
    .wrap.light { background: #fafafa; color: #1d1d1f; } .wrap.sepia { background: #f4ecd8; color: #433422; } .wrap.dark { background: #1c1c1e; color: #e5e5e7; }
    .bar { position: sticky; top: 0; display: flex; gap: 8px; justify-content: flex-end; padding: 10px 16px; font: 13px -apple-system, system-ui, sans-serif; background: inherit; opacity: .95; }
    button { font: inherit; padding: 4px 10px; border-radius: 8px; border: 1px solid rgba(128,128,128,.4); background: transparent; color: inherit; cursor: pointer; }
    article { max-width: 680px; margin: 20px auto 120px; padding: 0 20px; line-height: 1.7; }
    h1.title { font-size: 2em; line-height: 1.25; margin: 0 0 6px; } .site { font: 13px -apple-system, system-ui, sans-serif; opacity: .6; margin-bottom: 28px; }
    img { max-width: 100%; height: auto; border-radius: 6px; } a { color: #0a64d8; } .dark a { color: #6cb0ff; }
    pre { overflow-x: auto; padding: 12px; background: rgba(128,128,128,.15); border-radius: 6px; } blockquote { margin-left: 0; padding-left: 16px; border-left: 3px solid rgba(128,128,128,.5); }
  `;

  async function open() {
    const art = findArticle();
    if (!art) { flash("No article found on this page."); return; }
    const prefs = (await api.storage.local.get("reader")).reader || { theme: "light", size: 20 };
    hostEl = document.createElement("div");
    const shadow = hostEl.attachShadow({ mode: "closed" });
    const style = document.createElement("style"); style.textContent = CSS;
    const wrap = document.createElement("div"); wrap.className = `wrap ${prefs.theme}`;
    const bar = document.createElement("div"); bar.className = "bar";
    const body = document.createElement("article"); body.style.fontSize = prefs.size + "px";
    const title = document.createElement("h1"); title.className = "title";
    title.textContent = (document.querySelector("h1") || {}).textContent?.trim() || document.title;
    const site = document.createElement("div"); site.className = "site"; site.textContent = location.hostname;
    body.append(title, site);
    sanitize(art, body);

    const save = () => api.storage.local.set({ reader: prefs });
    const btn = (label, fn) => { const b = document.createElement("button"); b.textContent = label; b.addEventListener("click", fn); bar.appendChild(b); };
    for (const t of ["light", "sepia", "dark"]) btn(t, () => { prefs.theme = t; wrap.className = `wrap ${t}`; save(); });
    btn("A−", () => { prefs.size = Math.max(14, prefs.size - 2); body.style.fontSize = prefs.size + "px"; save(); });
    btn("A+", () => { prefs.size = Math.min(34, prefs.size + 2); body.style.fontSize = prefs.size + "px"; save(); });
    btn("Close", close);
    wrap.append(bar, body); shadow.append(style, wrap);
    document.documentElement.appendChild(hostEl);
    document.documentElement.dataset.ssDarkWas = document.documentElement.hasAttribute("data-ss-dark") ? "1" : "";
    document.documentElement.removeAttribute("data-ss-dark"); // the reader has its own themes
    document.documentElement.style.overflow = "hidden";
  }
  function close() {
    if (!hostEl) return;
    hostEl.remove(); hostEl = null;
    document.documentElement.style.overflow = "";
    if (document.documentElement.dataset.ssDarkWas) document.documentElement.setAttribute("data-ss-dark", "");
  }
  function flash(text) {
    const d = document.createElement("div");
    d.textContent = text;
    d.style.cssText = "position:fixed;top:16px;left:50%;transform:translateX(-50%);z-index:2147483647;background:#222;color:#fff;padding:8px 16px;border-radius:999px;font:13px -apple-system,sans-serif";
    document.documentElement.appendChild(d); setTimeout(() => d.remove(), 2200);
  }
  const toggle = () => (hostEl ? close() : open());

  window.addEventListener("keydown", (e) => {
    if (e.altKey && e.shiftKey && e.code === "KeyR") { e.preventDefault(); toggle(); }
    else if (e.key === "Escape" && hostEl) close();
  }, true);
  api.runtime.onMessage.addListener((msg) => { if (msg && msg.type === "toggle-reader") toggle(); });
})();
