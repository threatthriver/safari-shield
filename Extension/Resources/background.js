const api = typeof browser !== "undefined" ? browser : chrome;
const DEFAULTS = { startHour: 9, endHour: 18 };

const dayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

async function settings() {
  const { settings } = await api.storage.local.get("settings");
  return { ...DEFAULTS, ...(settings || {}) };
}

function hostOf(url) {
  try {
    const u = new URL(url);
    return /^https?:$/.test(u.protocol) ? u.hostname.replace(/^www\./, "") : null;
  } catch { return null; }
}

// Seconds of [from,to] that fall inside working hours, split per calendar day.
function split(from, to, s) {
  const out = {};
  let t = from;
  while (t < to) {
    const d = new Date(t);
    const start = new Date(d).setHours(s.startHour, 0, 0, 0);
    const end = new Date(d).setHours(s.endHour, 0, 0, 0);
    const nextMidnight = new Date(d).setHours(24, 0, 0, 0);
    const segEnd = Math.min(to, nextMidnight);
    const overlap = Math.min(segEnd, end) - Math.max(t, start);
    if (overlap > 0) out[dayKey(d)] = (out[dayKey(d)] || 0) + overlap / 1000;
    t = segEnd;
  }
  return out;
}

// Add elapsed time for the currently tracked host, then restart the clock.
async function flush(nextHost) {
  const { current, usage = {} } = await api.storage.local.get(["current", "usage"]);
  const now = Date.now();
  if (current && current.host) {
    const s = await settings();
    const elapsed = Math.min(now, current.since + 10 * 60 * 1000); // cap a stale session at 10 min
    for (const [day, secs] of Object.entries(split(current.since, elapsed, s))) {
      usage[day] = usage[day] || {};
      usage[day][current.host] = (usage[day][current.host] || 0) + secs;
    }
  }
  await api.storage.local.set({
    usage,
    current: nextHost ? { host: nextHost, since: now } : null,
  });
}

async function refresh() {
  const wins = await api.windows.getLastFocused().catch(() => null);
  if (!wins || !wins.focused) return flush(null);
  const [tab] = await api.tabs.query({ active: true, windowId: wins.id });
  return flush(tab ? hostOf(tab.url) : null);
}

api.tabs.onActivated.addListener(refresh);
api.tabs.onUpdated.addListener((id, change) => { if (change.url || change.status === "complete") refresh(); });
api.windows.onFocusChanged.addListener(refresh);
api.runtime.onInstalled.addListener(() => { api.alarms.create("tick", { periodInMinutes: 1 }); refresh(); });
api.runtime.onStartup.addListener(() => { api.alarms.create("tick", { periodInMinutes: 1 }); refresh(); });
api.alarms.onAlarm.addListener(refresh);

// ---------- Tracker badge ----------
const counts = {};
api.runtime.onMessage.addListener((msg, sender) => {
  if (msg && msg.type === "tracker-count" && sender.tab) {
    counts[sender.tab.id] = msg.count;
    api.action.setBadgeText({ tabId: sender.tab.id, text: msg.count ? String(msg.count) : "" });
    if (api.action.setBadgeBackgroundColor) api.action.setBadgeBackgroundColor({ tabId: sender.tab.id, color: "#0a64d8" });
  }
});
api.tabs.onUpdated.addListener((id, change) => {
  if (change.status === "loading" && change.url) { delete counts[id]; api.action.setBadgeText({ tabId: id, text: "" }); }
});
api.tabs.onRemoved.addListener((id) => { delete counts[id]; });

// ---------- Tab history (for "jump to previous tab") ----------
const history = {}; // windowId -> [tabId, ...]
api.tabs.onActivated.addListener(({ tabId, windowId }) => {
  const h = (history[windowId] = history[windowId] || []);
  if (h[h.length - 1] !== tabId) h.push(tabId);
  if (h.length > 20) h.shift();
});

// ---------- Keyboard commands ----------
if (api.commands && api.commands.onCommand) {
  api.commands.onCommand.addListener(async (command) => {
    if (command === "close-duplicates") await closeDuplicateTabs();
    else if (command === "save-group") await saveTabGroup();
    else if (command === "previous-tab") {
      const win = await api.windows.getLastFocused();
      const h = history[win.id] || [];
      for (let i = h.length - 2; i >= 0; i--) {
        const ok = await api.tabs.get(h[i]).catch(() => null);
        if (ok) { await api.tabs.update(h[i], { active: true }); break; }
      }
    } else if (command === "toggle-reader") {
      const [tab] = await api.tabs.query({ active: true, currentWindow: true });
      if (tab) api.tabs.sendMessage(tab.id, { type: "toggle-reader" }).catch(() => {});
    }
  });
}

// ---------- Study time ----------
let studyQueue = Promise.resolve();
api.runtime.onMessage.addListener((msg) => {
  if (msg && msg.type === "study-tick") studyQueue = studyQueue.then(() => recordStudy(msg)).catch(() => {});
});

async function recordStudy({ secs, label }) {
  const { study } = await api.storage.local.get("study");
  const data = study || { days: {}, last: 0 };
  const now = Date.now();
  // Two tabs ticking at once must not count the same wall-clock second twice.
  const sinceLast = (now - (data.last || 0)) / 1000;
  const add = Math.max(0, Math.min(Math.min(+secs || 0, 30), sinceLast));
  data.last = now;
  if (add > 0) {
    const key = SL.dayKey();
    const day = (data.days[key] = data.days[key] || { total: 0, items: {}, sessions: [] });
    day.total += add;
    day.items[label] = (day.items[label] || 0) + add;
    const last = day.sessions[day.sessions.length - 1];
    if (last && now - last[1] < 120000) last[1] = now;
    else day.sessions.push([now - add * 1000, now]);
  }
  await api.storage.local.set({ study: data });
}
