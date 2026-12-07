const $ = (id) => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; };
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

let days = {}, settings = SL.DEFAULTS, selected = SL.dayKey();

function level(secs, goal) {
  if (secs <= 0) return 0;
  if (secs < goal * 0.5) return 1;
  if (secs < goal) return 2;
  if (secs < goal * 2) return 3;
  return 4;
}
const niceDate = (key) => SL.parseKey(key).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", year: "numeric" });

async function load() {
  [days, settings] = await Promise.all([SL.getDays(), SL.getSettings()]);
  render();
}

function render() {
  const goal = settings.goalMinutes * 60;
  const today = SL.dayKey();
  const secsOf = (k) => (days[k] && days[k].total) || 0;
  $("goalLabel").textContent = SL.fmt(goal);

  // Today ring
  const t = secsOf(today);
  $("today").textContent = SL.fmt(t);
  $("todayGoal").textContent = `of ${SL.fmt(goal)} today`;
  $("arc").style.strokeDashoffset = String(263.9 * (1 - Math.min(1, t / goal)));

  // Streaks
  const st = SL.streaks(days, goal, today);
  $("cur").textContent = plural(st.current, "day");
  $("curNote").textContent = st.todayDone ? "Today's goal done" : `${SL.fmt(goal - t)} left to keep it`;
  $("longest").textContent = plural(st.longest, "day");

  // Week (Mon-Sun containing today), 365-day total, longest session
  const dow = (SL.parseKey(today).getDay() + 6) % 7;
  let week = 0, total = 0, active = 0, bestSession = 0;
  for (let i = 0; i < 365; i++) {
    const k = SL.addDays(today, -i), s = secsOf(k);
    total += s; if (s > 0) active++;
    if (i <= dow) week += s;
    bestSession = Math.max(bestSession, SL.longestSession(days[k]));
  }
  $("week").textContent = SL.fmt(week);
  $("total").textContent = SL.fmt(total);
  $("activeDays").textContent = plural(active, "active day");
  $("session").textContent = SL.fmt(bestSession);

  renderHeat(today, goal, secsOf);
  renderDetail(goal);
  renderBars(today, goal, secsOf);
  renderBehaviour(today);

  $("goal").value = settings.goalMinutes;
  $("allYT").checked = !!settings.countAllYouTube;
  $("sites").value = settings.sites.join("\n");
  $("distractSites").value = (settings.distractSites || []).join("\n");
  $("llmOn").checked = settings.llmEnabled;
  $("llmUrl").value = settings.llmUrl;
  $("llmKey").value = settings.llmKey;
}

// ---------- Behaviour ----------
const pct = (x) => (x === null ? "–" : `${Math.round(x * 100)}%`);
const hourName = (h) => (h === null ? "–" : `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`);
let behaviourData = null;

function renderBehaviour(today) {
  const b = (behaviourData = SL.behaviour(days, today)), m = b.today;
  $("state").textContent = b.label.name;
  $("state").className = `state ${["Deep focus", "Steady"].includes(b.label.name) ? "good" : ["Distracted", "Scattered"].includes(b.label.name) ? "bad" : ""}`;
  $("stateNote").textContent = b.label.note;
  $("mRatio").textContent = pct(m.focusRatio);
  $("mSwitch").textContent = m.switchesPerHour === null ? "–" : `${Math.round(m.switchesPerHour)} / hour`;
  $("mDistract").textContent = SL.fmt(m.distract);
  $("mHour").textContent = hourName(b.bestHour);
  $("mDay").textContent = b.bestWeekday === null ? "–" : WEEKDAYS[b.bestWeekday];
  $("distractions").replaceChildren(...(b.topDistractions.length ? b.topDistractions.map(([l, s]) => {
    const li = el("li"); li.append(el("span", l), el("span", SL.fmt(s))); return li;
  }) : [el("li", "None tracked yet.", "empty")]));
  SL.llmHealth().then((h) => { $("aiStatus").textContent = h.ok ? "Local AI online" : `Local AI: ${h.why}`; $("aiStatus").className = `pill${h.ok ? " on" : ""}`; });
  showCoach();
}

const COACH_SCHEMA = {
  type: "object",
  properties: { summary: { type: "string" }, insights: { type: "array", items: { type: "string" } }, suggestion: { type: "string" } },
  required: ["summary", "insights", "suggestion"],
};
function showCoach(c) {
  const box = $("coach");
  if (!c) { c = (window.__coach); if (!c) return; }
  const ul = el("ul"); for (const i of c.insights.slice(0, 4)) ul.appendChild(el("li", i));
  box.replaceChildren(el("p", c.summary), ul, el("p", c.suggestion, "tip"));
}
$("coachBtn").addEventListener("click", async () => {
  const btn = $("coachBtn"); btn.disabled = true; btn.textContent = "Thinking…";
  try {
    const b = behaviourData, mins = (s) => Math.round(s / 60);
    const facts = {
      goal_minutes: settings.goalMinutes, state_today: b.label.name,
      last_7_days: b.week.map((d) => ({ day: SL.parseKey(d.day).toLocaleDateString([], { weekday: "short" }), study_min: mins(d.study),
        distraction_min: mins(d.distract), longest_session_min: mins(d.longest), tab_switches: d.switches })),
      best_hour: hourName(b.bestHour), best_weekday: b.bestWeekday === null ? null : WEEKDAYS[b.bestWeekday],
      top_distractions_last_60_days: b.topDistractions.map(([l, s]) => `${l}: ${mins(s)} min`),
      current_streak_days: SL.streaks(days, settings.goalMinutes * 60).current,
    };
    const text = await SL.llmChat({
      messages: [
        { role: "system", content: "You are a concise study coach. Use only the numbers given. Do not invent data. Be specific and kind. Summary: one sentence under 25 words. Insights: 3 short sentences under 20 words each. Suggestion: one concrete action for tomorrow under 25 words." },
        { role: "user", content: JSON.stringify(facts) },
      ],
      temperature: 0.3, max_tokens: 300,
      response_format: { type: "json_schema", json_schema: { name: "coach", schema: COACH_SCHEMA } },
    });
    window.__coach = JSON.parse(text);
    await SL.ext.storage.local.set({ coach: { day: SL.dayKey(), ...window.__coach } });
    showCoach();
  } catch (err) {
    $("coach").replaceChildren(el("p", `Could not reach the local model: ${err.message}`, "empty"));
  }
  btn.disabled = false; btn.textContent = "Generate insights";
});
SL.ext.storage.local.get("coach").then(({ coach }) => { if (coach) { window.__coach = coach; showCoach(); } });

function renderHeat(today, goal, secsOf) {
  const heat = $("heat"), months = $("months");
  heat.replaceChildren(); months.replaceChildren();
  // Start on the Sunday 52 weeks before this week's Sunday, like GitHub.
  const start = SL.addDays(today, -SL.parseKey(today).getDay() - 52 * 7);
  let lastMonth = -1;
  for (let i = 0; i < 53 * 7; i++) {
    const k = SL.addDays(start, i);
    if (k > today) break;
    const d = SL.parseKey(k), week = Math.floor(i / 7);
    if (d.getDay() === 0 && d.getMonth() !== lastMonth) {
      lastMonth = d.getMonth();
      const m = el("span", MONTHS[lastMonth]); m.style.left = `${week * 15}px`; months.appendChild(m);
    }
    const s = secsOf(k);
    const c = el("i", undefined, `cell l${level(s, goal)}${k === selected ? " sel" : ""}`);
    c.title = `${s ? SL.fmt(s) : "No study"} · ${niceDate(k)}`;
    c.addEventListener("click", () => { selected = k; render(); });
    heat.appendChild(c);
  }
  months.style.width = `${53 * 15}px`;
}

function renderDetail(goal) {
  const d = days[selected], total = (d && d.total) || 0;
  $("detailTitle").textContent = selected === SL.dayKey() ? "Today" : niceDate(selected);
  const done = total >= goal;
  $("detailTotal").replaceChildren(document.createTextNode(SL.fmt(total)), el("small", done ? "goal reached" : `goal ${SL.fmt(goal)}`));
  const items = Object.entries((d && d.items) || {}).sort((a, b) => b[1] - a[1]);
  $("items").replaceChildren(...(items.length ? items.map(([label, secs]) => {
    const li = el("li"), row = el("div", undefined, "row"), bar = el("div", undefined, "bar"), fill = el("i");
    fill.style.width = `${(secs / items[0][1]) * 100}%`;
    row.append(el("span", label), el("span", SL.fmt(secs))); bar.appendChild(fill); li.append(row, bar);
    return li;
  }) : [el("li", "Nothing tracked this day.", "empty")]));
  const tf = (ms) => new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const sessions = ((d && d.sessions) || []).filter((s) => s[1] - s[0] >= 60000);
  $("sessions").replaceChildren(...(sessions.length ? sessions.map((s) => {
    const li = el("li"); li.append(el("span", `${tf(s[0])} – ${tf(s[1])}`), el("span", SL.fmt((s[1] - s[0]) / 1000))); return li;
  }) : [el("li", "No sessions over a minute.", "empty")]));
}

function renderBars(today, goal, secsOf) {
  const bars = $("bars");
  const keys = Array.from({ length: 7 }, (_, i) => SL.addDays(today, i - 6));
  const max = Math.max(goal * 1.25, ...keys.map(secsOf));
  const H = 130; // px of the plotted area
  const cols = keys.map((k) => {
    const s = secsOf(k), col = el("div", undefined, `col${s >= goal ? " hit" : ""}`);
    const fill = el("div", undefined, "fill"); fill.style.height = `${(s / max) * H}px`;
    col.append(el("div", s ? SL.fmt(s) : "", "val"), fill, el("div", WEEKDAYS[SL.parseKey(k).getDay()], "lbl"));
    return col;
  });
  const line = el("div", undefined, "goal");
  line.style.bottom = `${(goal / max) * H + 19}px`;
  bars.replaceChildren(...cols, line);
}

// ---------- Settings ----------
$("save").addEventListener("click", async () => {
  const sites = $("sites").value.split("\n").map((s) => s.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "")).filter(Boolean);
  const goalMinutes = Math.max(5, Math.min(1440, parseInt($("goal").value, 10) || 60));
  const clean = (id) => $(id).value.split("\n").map((s) => s.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "")).filter(Boolean);
  await SL.saveSettings({ ...settings, goalMinutes, sites: [...new Set(sites)], distractSites: [...new Set(clean("distractSites"))],
    countAllYouTube: $("allYT").checked, llmEnabled: $("llmOn").checked, llmUrl: $("llmUrl").value.trim() || SL.DEFAULTS.llmUrl, llmKey: $("llmKey").value.trim() });
  $("status").textContent = "Saved.";
  load();
});
$("export").addEventListener("click", async () => {
  const data = await SL.ext.storage.local.get(["study", "studySettings"]);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: "application/json" }));
  a.download = `safari-shield-study-${SL.dayKey()}.json`; a.click(); URL.revokeObjectURL(a.href);
});
$("import").addEventListener("change", async (e) => {
  const file = e.target.files[0]; if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!data.study || typeof data.study.days !== "object") throw new Error("not a study export");
    if (!confirm("Replace your current study data with this file?")) return;
    await SL.ext.storage.local.set({ study: data.study, ...(data.studySettings ? { studySettings: data.studySettings } : {}) });
    $("status").textContent = "Imported.";
  } catch (err) { $("status").textContent = `Import failed: ${err.message}`; }
  e.target.value = "";
});

SL.ext.storage.onChanged.addListener((c) => { if (c.study || c.studySettings) load(); });
load();
