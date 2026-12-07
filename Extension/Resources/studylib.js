// Shared study-tracking helpers (content script, background, popup, dashboard, new tab).
self.SL = (() => {
  const ext = typeof browser !== "undefined" ? browser : chrome;

  const DEFAULT_SITES = [
    "coursera.org", "udemy.com", "edx.org", "khanacademy.org", "nptel.ac.in", "swayam.gov.in", "ocw.mit.edu",
    "brilliant.org", "freecodecamp.org", "leetcode.com", "codeforces.com", "codechef.com", "hackerrank.com",
    "geeksforgeeks.org", "w3schools.com", "developer.mozilla.org", "docs.python.org", "realpython.com",
    "kaggle.com", "arxiv.org", "scholar.google.com", "wikipedia.org", "stackoverflow.com", "cs50.harvard.edu",
  ];
  const DEFAULTS = { goalMinutes: 60, sites: DEFAULT_SITES, countAllYouTube: false, videoOverrides: {}, channelOverrides: {} };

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

  return { ext, DEFAULTS, DEFAULT_SITES, dayKey, parseKey, addDays, getSettings, saveSettings, getDays, siteMatches, streaks, fmt, longestSession };
})();
