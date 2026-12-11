// What's new card (claude-loci-changelog-spec#CL1). UMD global LociWhatsNew.
(function (root) {
  const SEEN_KEY = "loci:whatsnew:seen";
  const KIND_LABEL = { new: "New", changed: "Changed", fixed: "Fixed", art: "New art" };
  const KIND_ORDER = ["new", "changed", "fixed", "art"];
  const BTN_WHATS = "What's new";
  const BTN_GOT = "Got it";

  function cmpVer(a, b) {
    const pa = String(a || "").split(".").map((n) => parseInt(n, 10) || 0);
    const pb = String(b || "").split(".").map((n) => parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      const d = (pa[i] || 0) - (pb[i] || 0);
      if (d) return d;
    }
    return 0;
  }

  // Unseen versions at or below running, newer than seen. First open (no seen): latest only.
  function unseen(data, running, seen) {
    const entries = (data && data.entries) || [];
    if (!running) return [];
    const atOrBelow = entries.filter((e) => cmpVer(e.version, running) <= 0);
    if (seen == null || seen === "") {
      return atOrBelow.length ? [atOrBelow[0]] : [];
    }
    return atOrBelow.filter((e) => cmpVer(e.version, seen) > 0);
  }

  function itemGroups(items) {
    const by = Object.fromEntries(KIND_ORDER.map((k) => [k, []]));
    for (const it of items || []) {
      if (by[it.kind]) by[it.kind].push(it);
    }
    return KIND_ORDER.filter((k) => by[k].length).map((k) => ({ kind: k, label: KIND_LABEL[k], items: by[k] }));
  }

  function renderEntry(entry, { open, limit = 6 } = {}) {
    const items = entry.items || [];
    const empty = !items.length;
    const shown = items.slice(0, limit);
    const more = Math.max(0, items.length - shown.length);
    const groups = itemGroups(shown);
    const body = empty
      ? `<p class="whats-new-empty">Small fixes and improvements.</p>`
      : groups.map((g) => `<div class="whats-new-group" data-kind="${g.kind}"><h4>${g.label}</h4><ul>${g.items.map((it) => `<li>${escapeHtml(it.text)}</li>`).join("")}</ul></div>`).join("")
        + (more ? `<button type="button" class="whats-new-more" data-more="${more}">+ ${more} more</button>` : "");
    const behind = entry.behindTheScenes > 0 ? `<p class="whats-new-behind">Also: ${entry.behindTheScenes} behind-the-scenes fixes</p>` : "";
    return `<details class="whats-new-entry" data-version="${escapeAttr(entry.version)}" ${open ? "open" : ""}>
      <summary>What's new in Loci ${escapeHtml(entry.version)}</summary>
      <div class="whats-new-body" data-all='${escapeAttr(JSON.stringify(items))}'>${body}${behind}</div>
    </details>`;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  function escapeAttr(s) {
    return escapeHtml(s).replace(/`/g, "&#96;");
  }

  // host: element; entries: list; opts: { history, running, onDismiss }
  function render(host, entries, opts = {}) {
    if (!host) return;
    const list = entries || [];
    if (!list.length) { host.hidden = true; host.innerHTML = ""; return; }
    host.hidden = false;
    const title = opts.history ? "What's new in Loci" : `What's new in Loci ${list[0].version}`;
    host.innerHTML = `<div class="whats-new-card" role="region" aria-label="${escapeAttr(title)}">
      <div class="whats-new-head"><b>${escapeHtml(title)}</b>
        <button type="button" class="whats-new-got" data-got>${BTN_GOT}</button>
        <button type="button" class="whats-new-x" data-got aria-label="Dismiss">×</button>
      </div>
      <div class="whats-new-list">${list.map((e, i) => renderEntry(e, { open: i === 0 })).join("")}</div>
    </div>`;
    const dismiss = () => {
      try { if (opts.running) localStorage.setItem(SEEN_KEY, opts.running); } catch { /* ignore */ }
      host.hidden = true; host.innerHTML = "";
      opts.onDismiss?.();
    };
    host.querySelectorAll("[data-got]").forEach((b) => { b.onclick = dismiss; });
    host.querySelectorAll(".whats-new-more").forEach((b) => {
      b.onclick = () => {
        const body = b.closest(".whats-new-body");
        let all = [];
        try { all = JSON.parse(body.getAttribute("data-all") || "[]"); } catch { all = []; }
        const groups = itemGroups(all);
        body.innerHTML = groups.map((g) => `<div class="whats-new-group" data-kind="${g.kind}"><h4>${g.label}</h4><ul>${g.items.map((it) => `<li>${escapeHtml(it.text)}</li>`).join("")}</ul></div>`).join("")
          + (Number(body.closest(".whats-new-entry")?.querySelector(".whats-new-behind") ? 0 : 0), "");
        const entry = list.find((e) => e.version === body.closest(".whats-new-entry")?.dataset.version);
        if (entry?.behindTheScenes > 0) body.insertAdjacentHTML("beforeend", `<p class="whats-new-behind">Also: ${entry.behindTheScenes} behind-the-scenes fixes</p>`);
      };
    });
    const doc = typeof document !== "undefined" ? document : null;
    const onKey = (ev) => { if (ev.key === "Escape") { dismiss(); doc?.removeEventListener?.("keydown", onKey); } };
    doc?.addEventListener?.("keydown", onKey);
  }

  function readSeen() {
    try { return localStorage.getItem(SEEN_KEY); } catch { return null; }
  }

  root.LociWhatsNew = { SEEN_KEY, BTN_WHATS, BTN_GOT, KIND_LABEL, unseen, render, readSeen, cmpVer };
})(typeof self !== "undefined" ? self : this);
