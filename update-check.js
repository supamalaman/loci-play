"use strict";
// The browser build's "update available" check (Mala, 2026-11-01: Redux needs the update bar the Mac app has).
// The build writes version.json (the version that was published); this compares it with the version the page is running
// (combat/version.js, written by ship.sh). The full app asks through web-shim.js; the Random Battle page and the phone Forum call watch().
(function (root) {
  const parts = (v) => String(v).split(".").map((n) => Number(n));
  const newer = (a, b) => {
    const x = parts(a), y = parts(b);
    for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0; }
    return false;
  };
  // version.json sits beside this script, so it is found from the script's own address, whatever address the page was opened at
  // (with or without the trailing slash). Without a document (tests) the plain relative name is used.
  const here = root.document && root.document.currentScript && root.document.currentScript.src;
  const where = () => (here ? new URL("version.json", here).href : "version.json") + "?t=" + Date.now();
  // fetcher is only replaced by tests. The query string defeats the host's cache so a fresh publish is seen at once.
  async function check(fetcher) {
    const running = root.ConceptCombatVersion || "";
    try {
      const r = await (fetcher || root.fetch.bind(root))(where(), { cache: "no-store" });
      if (!r.ok) throw new Error("no version.json");
      const staged = (await r.json()).version;
      return { running, staged: typeof staged === "string" ? staged : null, updateReady: !!running && typeof staged === "string" && /^\d+\.\d+\.\d+$/.test(staged) && newer(staged, running) };
    } catch (e) {
      return { running, staged: null, updateReady: false };
    }
  }
  // A page's own bar (#updateTicker): looked at now, every minute, and on coming back to the tab. busy() says a battle is on, so a tap asks before it reloads.
  function watch({ busy = () => false, reload = () => root.location.reload() } = {}) {
    const doc = root.document;
    async function refresh() {
      const v = await check(); if (!v.running) return;
      doc.querySelectorAll("[data-version]").forEach((el) => { el.textContent = `v${v.running}`; });
      const bar = doc.getElementById("updateTicker"); if (!bar) return;
      bar.hidden = !v.updateReady; if (!v.updateReady) return;
      bar.textContent = `Update available: Loci ${v.staged} is ready (you are on ${v.running}) · Reload to install`;
      bar.onclick = () => { if (!busy() || root.confirm("Reload Loci? Your current battle will end.")) reload(); };
    }
    root.setInterval(refresh, 60000); doc.addEventListener("visibilitychange", () => { if (!doc.hidden) refresh(); });
    return refresh();
  }
  root.ConceptCombatUpdate = { newer, check, watch };
})(typeof self !== "undefined" ? self : this);
