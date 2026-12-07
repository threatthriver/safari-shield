(() => {
  const api = typeof browser !== "undefined" ? browser : chrome;
  const flags = { blockShorts: true, blockPromos: true, autoPause: true };
  const attr = { blockShorts: "data-ss-block-shorts", blockPromos: "data-ss-block-promos" };

  function apply() {
    for (const k in attr) document.documentElement.toggleAttribute(attr[k], flags[k]);
    redirect();
  }

  // /shorts/ID -> /watch?v=ID so a Shorts link opens as a normal video.
  function redirect() {
    if (!flags.blockShorts) return;
    const m = location.pathname.match(/^\/shorts\/([\w-]+)/);
    if (m) location.replace(`/watch?v=${m[1]}`);
  }

  api.storage.local.get(Object.keys(flags)).then((v) => {
    for (const k in flags) flags[k] = v[k] !== false;
    apply();
  });
  api.storage.onChanged.addListener((changes) => {
    for (const k in flags) if (changes[k]) flags[k] = changes[k].newValue !== false;
    apply();
  });

  // Pause when the tab is hidden, resume when it is shown again (only if we paused it).
  let pausedByUs = null;
  document.addEventListener("visibilitychange", () => {
    const video = document.querySelector("video.html5-main-video") || document.querySelector("video");
    if (document.hidden) {
      if (flags.autoPause && video && !video.paused && !video.ended && !document.pictureInPictureElement) {
        video.pause();
        pausedByUs = video;
      }
    } else if (pausedByUs) {
      if (pausedByUs.isConnected && pausedByUs.paused) pausedByUs.play().catch(() => {});
      pausedByUs = null;
    }
  });

  // YouTube navigates without page loads.
  window.addEventListener("yt-navigate-start", redirect);
  window.addEventListener("yt-navigate-finish", redirect);
  window.addEventListener("popstate", redirect);
})();
