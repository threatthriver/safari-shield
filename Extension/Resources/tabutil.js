// Shared by the background script and the popup.
const tabApi = typeof browser !== "undefined" ? browser : chrome;

function normalizeUrl(url) {
  try { const u = new URL(url); u.hash = ""; return u.href.replace(/\/$/, ""); } catch { return url; }
}

async function closeDuplicateTabs() {
  const tabs = await tabApi.tabs.query({ currentWindow: true });
  const keep = new Map(); // url -> tab to keep
  const close = [];
  for (const t of tabs) {
    if (!t.url || !/^https?:/.test(t.url) || t.pinned) continue;
    const key = normalizeUrl(t.url), prev = keep.get(key);
    if (!prev) { keep.set(key, t); continue; }
    // Keep the active one, otherwise the first.
    if (t.active && !prev.active) { close.push(prev.id); keep.set(key, t); } else close.push(t.id);
  }
  if (close.length) await tabApi.tabs.remove(close);
  return close.length;
}

async function saveTabGroup(name) {
  const tabs = (await tabApi.tabs.query({ currentWindow: true })).filter((t) => /^https?:/.test(t.url || ""));
  if (!tabs.length) return null;
  const { groups = [] } = await tabApi.storage.local.get("groups");
  const group = { id: Date.now(), name: name || `Group ${groups.length + 1}`, tabs: tabs.map((t) => ({ url: t.url, title: t.title || t.url })) };
  groups.push(group);
  await tabApi.storage.local.set({ groups });
  return group;
}

async function restoreTabGroup(id) {
  const { groups = [] } = await tabApi.storage.local.get("groups");
  const g = groups.find((x) => x.id === id);
  if (!g) return;
  await tabApi.windows.create({ url: g.tabs.map((t) => t.url) });
}

async function deleteTabGroup(id) {
  const { groups = [] } = await tabApi.storage.local.get("groups");
  await tabApi.storage.local.set({ groups: groups.filter((g) => g.id !== id) });
}
