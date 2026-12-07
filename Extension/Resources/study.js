// Counts study time: lecture videos on YouTube (only while playing) and study sites (only while active).
(() => {
  const api = SL.ext;
  const isYT = /(^|\.)youtube\.com$/.test(location.hostname);
  const host = location.hostname.replace(/^www\./, "");
  let settings = { ...SL.DEFAULTS };
  let lastActivity = Date.now();

  SL.getSettings().then((s) => { settings = s; });
  api.storage.onChanged.addListener((c) => { if (c.studySettings) SL.getSettings().then((s) => { settings = s; }); });
  for (const ev of ["mousemove", "keydown", "scroll", "click", "wheel", "touchstart"]) {
    window.addEventListener(ev, () => { lastActivity = Date.now(); }, { passive: true, capture: true });
  }

  // ---------- YouTube classification ----------
  const KEYWORDS = /lecture|lesson|course|tutorial|\bclass\b|chapter|nptel|mit ocw|khan academy|crash course|syllabus|semester|revision|bootcamp|walkthrough|\bdsa\b|algorithms?|data structures?|full course|masterclass|explained/i;
  const metaCache = new Map();

  async function videoMeta(id) {
    if (metaCache.has(id)) return metaCache.get(id);
    const p = (async () => {
      try {
        const html = await (await fetch(`/watch?v=${encodeURIComponent(id)}`, { credentials: "omit" })).text();
        const pick = (re) => { const m = html.match(re); return m ? m[1] : ""; };
        const unesc = (s) => s.replace(/\\u0026/g, "&").replace(/\\"/g, '"').replace(/\\\\/g, "\\");
        return {
          category: pick(/"category":"([^"]+)"/),
          seconds: +pick(/"lengthSeconds":"(\d+)"/) || 0,
          channel: unesc(pick(/"ownerChannelName":"((?:[^"\\]|\\.)*)"/)),
          title: unesc(pick(/<meta name="title" content="([^"]*)"/)) || document.title.replace(/ - YouTube$/, ""),
        };
      } catch { return { category: "", seconds: 0, channel: "", title: document.title }; }
    })();
    metaCache.set(id, p);
    return p;
  }

  async function classify(id) {
    const m = await videoMeta(id);
    const label = `YouTube · ${m.channel || "Unknown channel"}`;
    const vo = settings.videoOverrides[id], co = settings.channelOverrides[m.channel];
    let study, why;
    if (vo !== undefined) { study = vo; why = "You marked this video"; }
    else if (co !== undefined) { study = co; why = "You marked this channel"; }
    else if (settings.countAllYouTube) { study = true; why = "Counting all YouTube"; }
    else if (/^education$/i.test(m.category)) { study = true; why = "YouTube category: Education"; }
    else if (m.seconds >= 600 && KEYWORDS.test(`${m.title} ${m.channel}`)) { study = true; why = "Long video with lecture keywords"; }
    else if (m.seconds >= 1800 && /science|technology/i.test(m.category)) { study = true; why = `Long ${m.category} video`; }
    else { study = false; why = `Not recognised as a lecture (${m.category || "no category"})`; }
    return { study, why, label, id, title: m.title, channel: m.channel };
  }

  const currentVideoId = () => (location.pathname === "/watch" ? new URLSearchParams(location.search).get("v") : null);
  const playingVideo = () => {
    const v = document.querySelector("video.html5-main-video") || document.querySelector("video");
    return v && !v.paused && !v.ended && v.readyState > 2 ? v : null;
  };

  // ---------- Heartbeat ----------
  async function tick() {
    if (document.hidden) return;
    let label = null;
    if (isYT) {
      const id = currentVideoId();
      if (!id || !playingVideo() || document.querySelector(".html5-video-player.ad-showing")) return;
      const c = await classify(id);
      if (c.study) label = c.label;
    } else if (SL.siteMatches(host, settings.sites)) {
      // Reading counts while you interact; a playing video (non-YouTube lectures) counts too.
      if (Date.now() - lastActivity < 90000 || playingVideo()) label = host;
    }
    if (label) api.runtime.sendMessage({ type: "study-tick", secs: 5, label }).catch(() => {});
  }
  setInterval(tick, 5000);

  // ---------- Popup status ----------
  api.runtime.onMessage.addListener((msg) => {
    if (!msg || msg.type !== "study-status") return;
    if (isYT) {
      const id = currentVideoId();
      return id ? classify(id).then((c) => ({ kind: "youtube", ...c })) : Promise.resolve({ kind: "youtube", none: true });
    }
    return Promise.resolve({ kind: "site", host, study: SL.siteMatches(host, settings.sites) });
  });
})();
