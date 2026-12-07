// Counts study time (lecture videos, study sites) and distraction time, only while you are actually active.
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
  const metaCache = new Map();   // video id -> Promise<meta>
  const aiCache = new Map();     // video id -> verdict | null (unavailable) | "pending"

  async function videoMeta(id) {
    if (metaCache.has(id)) return metaCache.get(id);
    const p = (async () => {
      try {
        const html = await (await fetch(`/watch?v=${encodeURIComponent(id)}`, { credentials: "omit" })).text();
        const pick = (re) => { const m = html.match(re); return m ? m[1] : ""; };
        const unesc = (s) => s.replace(/\\n/g, " ").replace(/\\u0026/g, "&").replace(/\\"/g, '"').replace(/\\\\/g, "\\");
        return {
          category: pick(/"category":"([^"]+)"/),
          seconds: +pick(/"lengthSeconds":"(\d+)"/) || 0,
          channel: unesc(pick(/"ownerChannelName":"((?:[^"\\]|\\.)*)"/)),
          title: unesc(pick(/<meta name="title" content="([^"]*)"/)) || document.title.replace(/ - YouTube$/, ""),
          description: unesc(pick(/"shortDescription":"((?:[^"\\]|\\.)*)"/)).slice(0, 400),
        };
      } catch { return { category: "", seconds: 0, channel: "", title: document.title, description: "" }; }
    })();
    metaCache.set(id, p);
    return p;
  }

  function heuristic(m) {
    if (/^education$/i.test(m.category)) return { study: true, why: "YouTube category: Education" };
    if (m.seconds >= 600 && KEYWORDS.test(`${m.title} ${m.channel}`)) return { study: true, why: "Long video with lecture keywords" };
    if (m.seconds >= 1800 && /science|technology/i.test(m.category)) return { study: true, why: `Long ${m.category} video` };
    return { study: false, why: `Not recognised as a lecture (${m.category || "no category"})` };
  }

  // Ask the local model once per video. Until it answers, the keyword rules decide.
  function askModel(id, m) {
    if (aiCache.has(id)) return aiCache.get(id);
    aiCache.set(id, "pending");
    api.runtime.sendMessage({ type: "classify-video", id, meta: m })
      .then((v) => aiCache.set(id, v || null))
      .catch(() => aiCache.set(id, null));
    return "pending";
  }

  async function classify(id) {
    const m = await videoMeta(id);
    const label = `YouTube · ${m.channel || "Unknown channel"}`;
    const vo = settings.videoOverrides[id], co = settings.channelOverrides[m.channel];
    let r;
    if (vo !== undefined) r = { study: vo, why: "You marked this video" };
    else if (co !== undefined) r = { study: co, why: "You marked this channel" };
    else if (settings.countAllYouTube) r = { study: true, why: "Counting all YouTube" };
    else {
      const ai = settings.llmEnabled ? askModel(id, m) : null;
      r = ai && ai !== "pending" ? { study: ai.study, why: `Local AI: ${ai.kind}. ${ai.reason}` } : heuristic(m);
    }
    return { ...r, label, id, title: m.title, channel: m.channel };
  }

  const currentVideoId = () => (location.pathname === "/watch" ? new URLSearchParams(location.search).get("v") : null);
  const playingVideo = () => {
    const v = document.querySelector("video.html5-main-video") || document.querySelector("video");
    return v && !v.paused && !v.ended && v.readyState > 2 ? v : null;
  };

  // ---------- Heartbeat ----------
  async function tick() {
    if (document.hidden) return;
    let label = null, kind = "study";
    if (isYT) {
      const id = currentVideoId();
      if (!id || !playingVideo() || document.querySelector(".html5-video-player.ad-showing")) return;
      const c = await classify(id);
      label = c.label; kind = c.study ? "study" : "distract";
    } else if (SL.siteMatches(host, settings.sites)) {
      if (Date.now() - lastActivity < 90000 || playingVideo()) label = host;       // reading or playing
    } else if (SL.siteMatches(host, settings.distractSites || [])) {
      if (Date.now() - lastActivity < 90000 || playingVideo()) { label = host; kind = "distract"; }
    }
    if (label) api.runtime.sendMessage({ type: "study-tick", secs: 5, label, kind }).catch(() => {});
  }
  setInterval(tick, 5000);

  // ---------- Popup status ----------
  api.runtime.onMessage.addListener((msg) => {
    if (!msg || msg.type !== "study-status") return;
    if (isYT) {
      const id = currentVideoId();
      return id ? classify(id).then((c) => ({ kind: "youtube", ...c })) : Promise.resolve({ kind: "youtube", none: true });
    }
    return Promise.resolve({ kind: "site", host, study: SL.siteMatches(host, settings.sites), distract: SL.siteMatches(host, settings.distractSites || []) });
  });
})();
