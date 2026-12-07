const api = typeof browser !== "undefined" ? browser : chrome;
const $ = (id) => document.getElementById(id);
const dayKey = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const fmt = (s) => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h ? `${h}h ${m}m` : m ? `${m}m` : `${s}s`; };
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; };

// ---------- Navigation ----------
for (const b of document.querySelectorAll("nav button")) {
  b.addEventListener("click", () => {
    document.querySelectorAll("nav button").forEach((x) => x.classList.toggle("on", x === b));
    for (const s of document.querySelectorAll("section")) s.hidden = s.id !== b.dataset.tab;
    if (b.dataset.tab === "study") renderStudy();
    if (b.dataset.tab === "tabs") renderTabs();
    if (b.dataset.tab === "time") renderTime();
  });
}

// ---------- Current site ----------
let activeTab = null, host = "";
async function init() {
  [activeTab] = await api.tabs.query({ active: true, currentWindow: true });
  try { host = new URL(activeTab.url).hostname.replace(/^www\./, ""); } catch { host = ""; }
  $("site").textContent = host || "SAFARI Shield";
  const { darkSites = [] } = await api.storage.local.get("darkSites");
  $("dark").checked = darkSites.includes(host);
  $("dark").disabled = !host;
  $("reader").disabled = !host;
  try {
    const res = await api.tabs.sendMessage(activeTab.id, { type: "get-count" });
    $("trackers").textContent = res && res.count ? res.count : 0;
  } catch { /* page has no content script (e.g. start page) */ }
}
$("dark").addEventListener("change", async () => {
  const { darkSites = [] } = await api.storage.local.get("darkSites");
  const next = $("dark").checked ? [...new Set([...darkSites, host])] : darkSites.filter((h) => h !== host);
  await api.storage.local.set({ darkSites: next });
});
$("reader").addEventListener("click", async () => {
  await api.tabs.sendMessage(activeTab.id, { type: "toggle-reader" }).catch(() => {});
  window.close();
});

// ---------- Toggles ----------
for (const box of document.querySelectorAll("input[data-key]")) {
  const key = box.dataset.key;
  api.storage.local.get(key).then((v) => { box.checked = v[key] !== false; });
  box.addEventListener("change", () => api.storage.local.set({ [key]: box.checked }));
}

// ---------- Tabs ----------
async function renderTabs() {
  const q = $("search").value.trim().toLowerCase();
  const tabs = (await api.tabs.query({ currentWindow: true }))
    .filter((t) => !q || (t.title || "").toLowerCase().includes(q) || (t.url || "").toLowerCase().includes(q));
  $("tablist").replaceChildren(...tabs.map((t) => {
    const li = el("li", undefined, t.active ? "active" : "");
    li.append(el("span", t.title || t.url));
    li.addEventListener("click", async () => { await api.tabs.update(t.id, { active: true }); window.close(); });
    return li;
  }));
  const { groups = [] } = await api.storage.local.get("groups");
  $("groups").replaceChildren(...groups.map((g) => {
    const li = el("li");
    li.append(el("span", `${g.name} (${g.tabs.length})`));
    const open = el("button", "Restore"), del = el("button", "✕");
    open.addEventListener("click", () => restoreTabGroup(g.id));
    del.addEventListener("click", async () => { await deleteTabGroup(g.id); renderTabs(); });
    li.append(open, del);
    return li;
  }));
}
$("search").addEventListener("input", renderTabs);
$("search").addEventListener("keydown", async (e) => {
  if (e.key !== "Enter") return;
  const q = $("search").value.trim().toLowerCase();
  const [first] = (await api.tabs.query({ currentWindow: true })).filter((t) => (t.title || "").toLowerCase().includes(q) || (t.url || "").toLowerCase().includes(q));
  if (first) { await api.tabs.update(first.id, { active: true }); window.close(); }
});
$("dupes").addEventListener("click", async () => {
  const n = await closeDuplicateTabs();
  $("dupes").textContent = n ? `Closed ${n} duplicate${n > 1 ? "s" : ""}` : "No duplicates found";
  setTimeout(() => { $("dupes").replaceChildren(document.createTextNode("Close duplicate tabs "), el("small", "⌥⇧X")); }, 1800);
  renderTabs();
});
$("saveGroup").addEventListener("click", async () => {
  await saveTabGroup($("groupName").value.trim());
  $("groupName").value = "";
  renderTabs();
});

// ---------- Time ----------
async function renderTime() {
  const { usage = {}, settings = {} } = await api.storage.local.get(["usage", "settings"]);
  const rows = Object.entries(usage[dayKey()] || {}).sort((a, b) => b[1] - a[1]);
  $("total").textContent = fmt(rows.reduce((n, r) => n + r[1], 0));
  $("list").replaceChildren(...rows.slice(0, 12).map(([h, s]) => {
    const li = el("li");
    li.append(el("span", h), el("span", fmt(s)));
    return li;
  }));
  $("start").value = settings.startHour ?? 9;
  $("end").value = settings.endHour ?? 18;
}
for (const id of ["start", "end"]) {
  $(id).addEventListener("change", () =>
    api.storage.local.set({ settings: { startHour: +$("start").value, endHour: +$("end").value } }));
}
$("reset").addEventListener("click", async () => {
  const { usage = {} } = await api.storage.local.get("usage");
  delete usage[dayKey()];
  await api.storage.local.set({ usage });
  renderTime();
});


// ---------- Study ----------
async function renderStudy() {
  const [days, st] = await Promise.all([SL.getDays(), SL.getSettings()]);
  const goal = st.goalMinutes * 60, today = (days[SL.dayKey()] || {}).total || 0, s = SL.streaks(days, goal);
  $("studyToday").textContent = `${SL.fmt(today)} / ${SL.fmt(goal)}`;
  $("studyBar").style.width = `${Math.min(100, (today / goal) * 100)}%`;
  $("streakNum").textContent = s.current;
  $("streakNote").textContent = s.todayDone ? "today's goal done" : `${SL.fmt(goal - today)} to keep it`;

  const actions = $("pageActions"), status = $("pageStatus");
  actions.replaceChildren();
  let info = null;
  try { info = await api.tabs.sendMessage(activeTab.id, { type: "study-status" }); } catch {}
  const addBtn = (label, fn) => { const b = el("button", label, "wide"); b.addEventListener("click", async () => { await fn(); renderStudy(); }); actions.appendChild(b); };
  const update = async (fn) => { const cur = await SL.getSettings(); fn(cur); await SL.saveSettings(cur); };
  if (!info) { status.textContent = "Open a web page to see whether it counts."; return; }
  if (info.kind === "youtube") {
    if (info.none) { status.textContent = "Open a video to see whether it counts."; return; }
    status.textContent = `${info.study ? "Counting as study" : "Not counted"}: ${info.why}.`;
    addBtn(info.study ? "Don't count this video" : "Count this video as study", () => update((c) => { c.videoOverrides[info.id] = !info.study; }));
    if (info.channel) addBtn(info.study ? `Never count ${info.channel}` : `Always count ${info.channel}`, () => update((c) => { c.channelOverrides[info.channel] = !info.study; }));
  } else {
    status.textContent = info.study ? `${info.host} counts as a study site while you are active on it.`
      : info.distract ? `${info.host} counts as a distraction site.` : `${info.host} is not tracked.`;
    addBtn(info.study ? "Stop counting this site" : "Count this site as study", () => update((c) => {
      c.sites = info.study ? c.sites.filter((x) => !(info.host === x || info.host.endsWith("." + x))) : [...new Set([...c.sites, info.host])];
    }));
  }
}
$("openDash").addEventListener("click", () => { api.tabs.create({ url: api.runtime.getURL("dashboard.html") }); window.close(); });

init();
