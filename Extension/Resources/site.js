(() => {
  const api = typeof browser !== "undefined" ? browser : chrome;
  const root = document.documentElement;
  const host = location.hostname.replace(/^www\./, "");
  const flags = { blockCookies: true, stripParams: true, darkSites: [] };

  // ---------- Settings ----------
  function apply() {
    root.toggleAttribute("data-ss-hide-cookies", flags.blockCookies);
    root.toggleAttribute("data-ss-dark", flags.darkSites.includes(host));
  }
  api.storage.local.get(["blockCookies", "stripParams", "darkSites"]).then((v) => {
    flags.blockCookies = v.blockCookies !== false;
    flags.stripParams = v.stripParams !== false;
    flags.darkSites = v.darkSites || [];
    apply(); cleanLocation(); scheduleScan();
  });
  api.storage.onChanged.addListener((c) => {
    if (c.blockCookies) flags.blockCookies = c.blockCookies.newValue !== false;
    if (c.stripParams) flags.stripParams = c.stripParams.newValue !== false;
    if (c.darkSites) flags.darkSites = c.darkSites.newValue || [];
    apply();
  });

  async function toggleDark() {
    const { darkSites = [] } = await api.storage.local.get("darkSites");
    const next = darkSites.includes(host) ? darkSites.filter((h) => h !== host) : [...darkSites, host];
    await api.storage.local.set({ darkSites: next });
  }
  window.addEventListener("keydown", (e) => {
    if (e.altKey && e.shiftKey && e.code === "KeyD") { e.preventDefault(); toggleDark(); }
  }, true);

  // ---------- Tracking parameters ----------
  const TRACKING = /^(utm_[a-z_]+|fbclid|gclid|dclid|gbraid|wbraid|msclkid|twclid|ttclid|yclid|igshid|mc_eid|mc_cid|_hsenc|_hsmi|mkt_tok|vero_id|oly_enc_id|oly_anon_id)$/i;
  function clean(href) {
    let u;
    try { u = new URL(href, location.href); } catch { return href; }
    if (!/^https?:$/.test(u.protocol)) return href;
    let changed = false;
    for (const k of [...u.searchParams.keys()]) {
      if (TRACKING.test(k)) { u.searchParams.delete(k); changed = true; }
    }
    return changed ? u.toString() : href;
  }
  function cleanLocation() {
    if (!flags.stripParams) return;
    const c = clean(location.href);
    if (c !== location.href) history.replaceState(history.state, "", c);
  }
  document.addEventListener("click", (e) => {
    if (!flags.stripParams) return;
    const a = e.target.closest && e.target.closest("a[href]");
    if (a) { const c = clean(a.href); if (c !== a.href) a.href = c; }
  }, true);

  // ---------- Cookie banners: click "reject" ----------
  const REJECT_IDS = [
    "#onetrust-reject-all-handler", "#CybotCookiebotDialogBodyButtonDecline", "#CybotCookiebotDialogBodyLevelButtonLevelOptinDeclineAll",
    ".didomi-continue-without-agreeing", "#didomi-notice-disagree-button", ".cc-deny", ".cookie-reject", "#cookie-law-info-reject",
    ".osano-cm-denyAll", "button[data-testid='uc-deny-all-button']", ".fc-cta-do-not-consent", ".qc-cmp2-summary-buttons button[mode='secondary']",
    "#truste-consent-required", ".sp_choice_type_13",
  ];
  const REJECT_TEXT = /^\s*(reject( all)?|decline( all)?|deny( all)?|refuse( all)?|only (necessary|essential)( cookies)?|(necessary|essential) (cookies )?only|continue without accepting|reject non-?essential|disagree)\s*$/i;
  const BANNER = '[id*="cookie" i],[class*="cookie" i],[id*="consent" i],[class*="consent" i],[id*="gdpr" i],[class*="gdpr" i],[role="dialog"],[aria-modal="true"]';
  let rejected = false;
  function tryReject() {
    if (!flags.blockCookies || rejected) return;
    for (const sel of REJECT_IDS) {
      const el = document.querySelector(sel);
      if (el) { el.click(); rejected = true; return; }
    }
    for (const box of document.querySelectorAll(BANNER)) {
      if (!/cookie|consent|privacy|gdpr/i.test(box.textContent.slice(0, 2000))) continue;
      for (const b of box.querySelectorAll("button, a[role='button'], [role='button']")) {
        if (REJECT_TEXT.test(b.textContent)) { b.click(); rejected = true; return; }
      }
    }
  }

  // ---------- Tracker counter (badge) ----------
  const trackers = new Set(self.SS_TRACKERS || []);
  const isTracker = (hostname) => {
    const parts = hostname.split(".");
    for (let i = 0; i < parts.length - 1; i++) if (trackers.has(parts.slice(i).join("."))) return true;
    return false;
  };
  let lastCount = -1, timer = null;
  function scan() {
    timer = null;
    tryReject();
    const seen = new Set();
    for (const el of document.querySelectorAll("script[src], img[src], iframe[src], link[href], embed[src]")) {
      try {
        const u = new URL(el.src || el.href, location.href);
        if (u.hostname !== location.hostname && isTracker(u.hostname)) seen.add(u.hostname);
      } catch {}
    }
    if (seen.size !== lastCount) {
      lastCount = seen.size;
      api.runtime.sendMessage({ type: "tracker-count", count: seen.size, hosts: [...seen] }).catch(() => {});
    }
  }
  function scheduleScan() { if (!timer) timer = setTimeout(scan, 600); }
  new MutationObserver(scheduleScan).observe(root, { childList: true, subtree: true });
  window.addEventListener("load", scheduleScan);
  api.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === "get-count") return Promise.resolve({ count: Math.max(lastCount, 0) });
  });
})();
