const api = typeof browser !== "undefined" ? browser : chrome;
const API = "https://commons.wikimedia.org/w/api.php";
const CATEGORIES = ["landscapes", "mountains", "forests", "coasts", "bodies_of_water", "volcanoes", "islands"]
  .map((c) => `Category:Featured_pictures_of_${c}`);

const todayKey = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
const dayNumber = () => Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 86400000);

async function query(params) {
  const url = `${API}?${new URLSearchParams({ format: "json", origin: "*", ...params })}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(res.status);
  return res.json();
}

// Pick a photo for a given seed: category by day, file by a day-based hash.
async function pickPhoto(seed) {
  const cat = CATEGORIES[seed % CATEGORIES.length];
  const list = await query({ action: "query", list: "categorymembers", cmtitle: cat, cmtype: "file", cmlimit: "500" });
  const files = list.query.categorymembers.map((m) => m.title).filter((t) => /\.jpe?g$/i.test(t));
  if (!files.length) throw new Error("empty category");
  const start = (seed * 7919) % files.length;
  const batch = Array.from({ length: 10 }, (_, i) => files[(start + i) % files.length]);
  const info = await query({
    action: "query", titles: batch.join("|"), prop: "imageinfo",
    iiprop: "url|size|extmetadata", iiurlwidth: "2560", iiextmetadatafilter: "Artist|LicenseShortName|ObjectName",
  });
  const pages = Object.values(info.query.pages)
    .map((p) => ({ title: p.title, ii: p.imageinfo && p.imageinfo[0] }))
    .filter((p) => p.ii)
    .sort((a, b) => batch.indexOf(a.title) - batch.indexOf(b.title));
  // Prefer wide, high-resolution photos; panoramas and portraits make poor wallpapers.
  const good = pages.find((p) => p.ii.width >= 2400 && p.ii.width / p.ii.height > 1.3 && p.ii.width / p.ii.height < 2.2) || pages[0];
  if (!good) throw new Error("no usable photo");
  const meta = good.ii.extmetadata || {};
  const strip = (h) => (h ? h.replace(/<[^>]*>/g, "").trim() : "");
  return {
    url: good.ii.thumburl || good.ii.url,
    name: strip(meta.ObjectName && meta.ObjectName.value) || good.title.replace(/^File:/, "").replace(/\.\w+$/, ""),
    artist: strip(meta.Artist && meta.Artist.value),
    license: strip(meta.LicenseShortName && meta.LicenseShortName.value),
    page: `https://commons.wikimedia.org/wiki/${encodeURIComponent(good.title.replace(/ /g, "_"))}`,
  };
}

function show(photo) {
  const img = new Image();
  img.onload = () => {
    const bg = document.getElementById("bg");
    bg.style.backgroundImage = `url("${photo.url}")`;
    bg.classList.add("on");
  };
  img.src = photo.url;
  const credit = document.getElementById("credit");
  credit.textContent = [photo.name, photo.artist && `by ${photo.artist}`, photo.license].filter(Boolean).join(" · ");
  credit.href = photo.page;
}

async function load(forceNew) {
  const { wallpaper } = await api.storage.local.get("wallpaper");
  if (!forceNew && wallpaper && wallpaper.date === todayKey()) return show(wallpaper.photo);
  if (wallpaper && !forceNew) show(wallpaper.photo); // show yesterday's while fetching
  try {
    const seed = forceNew ? Math.floor(Math.random() * 100000) : dayNumber();
    const photo = await pickPhoto(seed);
    show(photo);
    if (!forceNew) await api.storage.local.set({ wallpaper: { date: todayKey(), photo } });
  } catch (e) {
    document.getElementById("credit").textContent = "Offline. Photo will refresh when you reconnect.";
  }
}

function tick() {
  const d = new Date();
  document.getElementById("time").textContent = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const h = d.getHours();
  document.getElementById("greeting").textContent =
    `${h < 5 ? "Good night" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"}`;
}
tick(); setInterval(tick, 10000);
document.getElementById("next").addEventListener("click", () => load(true));
load(false);

// ---------- Notes and to-do ----------
(async () => {
  const $ = (id) => document.getElementById(id);
  const { todos = [], notes = "", panelOpen = false } = await api.storage.local.get(["todos", "notes", "panelOpen"]);
  let list = todos;
  $("notes").value = notes;
  $("panel").hidden = !panelOpen;

  const save = () => api.storage.local.set({ todos: list });
  function render() {
    $("todos").replaceChildren(...list.map((t) => {
      const li = document.createElement("li");
      if (t.done) li.className = "done";
      const box = document.createElement("input"); box.type = "checkbox"; box.checked = t.done;
      box.addEventListener("change", () => { t.done = box.checked; save(); render(); });
      const text = document.createElement("span"); text.textContent = t.text;
      const del = document.createElement("button"); del.textContent = "✕"; del.title = "Delete";
      del.addEventListener("click", () => { list = list.filter((x) => x !== t); save(); render(); });
      li.append(box, text, del);
      return li;
    }));
  }
  render();

  $("todoForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const text = $("todoInput").value.trim();
    if (!text) return;
    list.push({ text, done: false });
    $("todoInput").value = "";
    save(); render();
  });
  let t;
  $("notes").addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => api.storage.local.set({ notes: $("notes").value }), 300); });
  $("toggle").addEventListener("click", () => {
    $("panel").hidden = !$("panel").hidden;
    api.storage.local.set({ panelOpen: !$("panel").hidden });
  });
})();

// ---------- Study streak ----------
(async () => {
  const [days, st] = await Promise.all([SL.getDays(), SL.getSettings()]);
  const goal = st.goalMinutes * 60, today = (days[SL.dayKey()] || {}).total || 0, s = SL.streaks(days, goal);
  document.getElementById("streakDays").textContent = s.current;
  document.getElementById("streakProg").textContent = s.todayDone ? "goal done" : `${SL.fmt(today)} / ${SL.fmt(goal)}`;
})();
