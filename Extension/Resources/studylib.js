// Shared study-tracking helpers (content script, background, popup, dashboard, new tab).
self.SL = (() => {
  const ext = typeof browser !== "undefined" ? browser : chrome;

  const DEFAULT_SITES = [
    "coursera.org", "udemy.com", "edx.org", "khanacademy.org", "nptel.ac.in", "swayam.gov.in", "ocw.mit.edu",
    "brilliant.org", "freecodecamp.org", "leetcode.com", "codeforces.com", "codechef.com", "hackerrank.com",
    "geeksforgeeks.org", "w3schools.com", "developer.mozilla.org", "docs.python.org", "realpython.com",
    "kaggle.com", "arxiv.org", "scholar.google.com", "wikipedia.org", "stackoverflow.com", "cs50.harvard.edu",
  ];
  const DEFAULT_DISTRACT = [
    "instagram.com", "facebook.com", "x.com", "twitter.com", "reddit.com", "tiktok.com", "snapchat.com",
    "netflix.com", "twitch.tv", "primevideo.com", "hotstar.com", "9gag.com", "pinterest.com",
  ];
  const DEFAULTS = {
    goalMinutes: 60, sites: DEFAULT_SITES, distractSites: DEFAULT_DISTRACT, countAllYouTube: false,
    videoOverrides: {}, channelOverrides: {},
    llmEnabled: true, llmUrl: "http://127.0.0.1:8081", llmKey: "",
  };

  const pad = (n) => String(n).padStart(2, "0");
  const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseKey = (k) => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };
  const addDays = (k, n) => { const d = parseKey(k); d.setDate(d.getDate() + n); return dayKey(d); };

  async function getSettings() {
    const { studySettings } = await ext.storage.local.get("studySettings");
    return { ...DEFAULTS, ...(studySettings || {}) };
  }
  const saveSettings = (s) => ext.storage.local.set({ studySettings: s });
  async function getDays() {
    const { study } = await ext.storage.local.get("study");
    return (study && study.days) || {};
  }
  const siteMatches = (host, sites) => {
    host = host.replace(/^www\./, "");
    return sites.some((s) => host === s || host.endsWith("." + s));
  };

  // A day counts toward the streak when it reaches the goal. The streak stays alive through
  // today until midnight, so an unfinished today does not reset it.
  function streaks(days, goalSecs, today = dayKey()) {
    const ok = (k) => ((days[k] && days[k].total) || 0) >= goalSecs;
    const todayDone = ok(today);
    let cursor = todayDone ? today : addDays(today, -1);
    let current = 0;
    while (ok(cursor)) { current++; cursor = addDays(cursor, -1); }
    let longest = 0, run = 0, prev = null;
    for (const k of Object.keys(days).filter(ok).sort()) {
      run = prev && addDays(prev, 1) === k ? run + 1 : 1;
      longest = Math.max(longest, run); prev = k;
    }
    return { current, longest: Math.max(longest, current), todayDone };
  }

  function fmt(secs) {
    secs = Math.round(secs || 0);
    const h = Math.floor(secs / 3600), m = Math.floor((secs % 3600) / 60);
    return h ? (m ? `${h}h ${m}m` : `${h}h`) : m ? `${m}m` : secs ? "<1m" : "0m";
  }
  const longestSession = (day) => ((day && day.sessions) || []).reduce((n, s) => Math.max(n, (s[1] - s[0]) / 1000), 0);

  // ---------- Local model (llama-server running LFM3) ----------
  async function llmChat(body, timeoutMs = 60000) {
    const st = await getSettings();
    if (!st.llmEnabled) throw new Error("Local AI is turned off");
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const res = await fetch(`${st.llmUrl.replace(/\/$/, "")}/v1/chat/completions`, {
        method: "POST", signal: ctl.signal,
        headers: { "Content-Type": "application/json", ...(st.llmKey ? { Authorization: `Bearer ${st.llmKey}` } : {}) },
        body: JSON.stringify({ temperature: 0, chat_template_kwargs: { enable_thinking: false }, ...body }),
      });
      if (res.status === 401) throw new Error("Wrong API key");
      if (!res.ok) throw new Error(`Model server error ${res.status}`);
      const out = await res.json();
      return out.choices[0].message.content;
    } finally { clearTimeout(t); }
  }
  async function llmHealth() {
    const st = await getSettings();
    if (!st.llmEnabled) return { ok: false, why: "Turned off" };
    try {
      const res = await fetch(`${st.llmUrl.replace(/\/$/, "")}/health`);
      return res.ok ? { ok: true } : { ok: false, why: `Server says ${res.status}` };
    } catch { return { ok: false, why: "Not running" }; }
  }

  // ---------- Behaviour ----------
  // Deterministic metrics and label from tracked activity. The model only writes the narrative.
  function dayMetrics(day) {
    const d = day || {};
    const study = d.total || 0, distract = d.distractTotal || 0, active = study + distract;
    const longest = longestSession(d);
    const sessions = (d.sessions || []).filter((s) => s[1] - s[0] >= 60000);
    return {
      study, distract, longest, sessions: sessions.length, switches: d.switches || 0,
      focusRatio: active > 0 ? study / active : null,
      switchesPerHour: active >= 600 ? (d.switches || 0) / (active / 3600) : null,
      firstStart: (d.sessions && d.sessions[0]) ? new Date(d.sessions[0][0]).getHours() : null,
    };
  }
  function label(m) {
    if (m.study + m.distract < 300) return { name: "No activity yet", note: "Play a lecture or open a study site to start." };
    if (m.distract >= m.study && m.distract >= 1200) return { name: "Distracted", note: "More time on distraction sites than studying." };
    if (m.longest >= 2700 && m.focusRatio >= 0.7) return { name: "Deep focus", note: "A long unbroken session with little distraction." };
    if (m.switchesPerHour !== null && m.switchesPerHour >= 40) return { name: "Scattered", note: "Very frequent tab switching." };
    if (m.study >= 1500 && m.focusRatio >= 0.5) return { name: "Steady", note: "Consistent study with some breaks." };
    return { name: "Warming up", note: "Not much data yet today." };
  }
  function behaviour(days, today = dayKey()) {
    const last7 = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
    const byHour = new Array(24).fill(0), byWeekday = new Array(7).fill(0), distractions = {};
    for (let i = 0; i < 60; i++) {
      const k = addDays(today, -i), d = days[k];
      if (!d) continue;
      byWeekday[parseKey(k).getDay()] += d.total || 0;
      for (const s of d.sessions || []) {   // spread each session over the hours it touches
        for (let t = s[0]; t < s[1];) {
          const hEnd = new Date(t).setMinutes(60, 0, 0), seg = Math.min(s[1], hEnd);
          byHour[new Date(t).getHours()] += (seg - t) / 1000; t = seg;
        }
      }
      for (const [l, v] of Object.entries(d.distract || {})) distractions[l] = (distractions[l] || 0) + v;
    }
    const best = (arr) => (Math.max(...arr) > 0 ? arr.indexOf(Math.max(...arr)) : null);
    const m = dayMetrics(days[today]);
    return {
      today: m, label: label(m),
      week: last7.map((k) => ({ day: k, ...dayMetrics(days[k]) })),
      bestHour: best(byHour), bestWeekday: best(byWeekday),
      topDistractions: Object.entries(distractions).sort((a, b) => b[1] - a[1]).slice(0, 5),
    };
  }

  return { ext, llmChat, llmHealth, behaviour, DEFAULT_DISTRACT, DEFAULTS, DEFAULT_SITES, dayKey, parseKey, addDays, getSettings, saveSettings, getDays, siteMatches, streaks, fmt, longestSession };
})();
