"use strict";
// The Mind Palace screen, slice MP1 (codex-mind-palace-visit-spec, MP1). Mounts town/town.js on the Palace layout with the
// account's resident roster, a Leave Palace return, and a per-resident topic panel (room + know). C10: a new screen is its
// own file; ui.js showPalace mounts it. Talk changes nothing: topics never call setAccount (spec: no XP, resources, pact,
// trial, charge, Coherence or form changes from talking).
//
//   mount(host, ctx)  ctx = { account(), Town, back() } (setAccount unused: visits write nothing)
//   current()         the open visit's { town, session }, or null (the page test drives it)
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./palace-data.js"), require("./palace.js"), require("../summons/summons-data.js"), require("../account/tenancy.js"));
  else root.ConceptCombatPalaceUI = factory(root.ConceptCombatPalaceData, root.ConceptCombatPalace, root.ConceptCombatSummonData, root.ConceptCombatTenancy);
})(typeof self !== "undefined" ? self : this, function (PD, Palace, SD, Tenancy) {
  const esc = (s) => String(s ?? "").replace(/[&<>\x22]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\x22": "&quot;" }[c]));
  let open = null;   // one visit at a time: a new mount closes the last one
  let visits = 0;    // session visit counter: the know variant is deterministic within a visit

  // Passed tandems from the account record (account/account.js tandemsPassed: status "passed").
  const passedTandems = (account) => Object.entries((account && account.tandems) || {}).filter(([, r]) => r && r.status === "passed").map(([id]) => id);

  function buildTown(residents) {
    const size = Math.max(PD.SIZE, ...residents.filter((r) => r.at).map((r) => Math.ceil(Math.max(...r.at) + 2)));
    return { SIZE: size, surfaceAt: (x, y) => PD.surfaceAt(x, y) || (x >= 0 && y >= 0 && x < size && y < size ? "marble" : null), buildings: PD.buildings, npcs: [], start: PD.start, TILE_W: PD.TILE_W, TILE_H: PD.TILE_H };
  }

  // Summon idle art lives under its own folder; the town's objects and your own walking pictures are flat files (spec: reuse indoor art).
  const spriteUrl = (k) => /^(objects|town)\//.test(k) ? `combat/sprites/${k}.png` : `combat/sprites/${k}/idle.png`;

  // Empty wings stay walkable with a sign (spec: signsFor in palace.js). A sign has no resident: onTalk returns
  // false and town talk shows its line.
  function addSigns(town, residents) {
    for (const n of Palace.signsFor(residents)) town.npcs.push(n);
  }

  function mount(host, ctx) {
    if (open) { open.town.destroy(); open = null; }
    const account = ctx.account();
    const residents = Palace.place([...Palace.roster(account, SD, passedTandems(account)), ...Palace.tenants(account, Tenancy)]);
    const town = buildTown(residents);
    for (const r of residents) if (r.at) town.npcs.push({ id: "res-" + r.id, name: r.name, sprite: r.sprite, at: r.at, resident: r, click: true, height: Palace.heightOf(r, ctx.scaleOf) });
    addSigns(town, residents);
    const visitIndex = visits++;
    host.innerHTML = "";
    const inner = document.createElement("div"); inner.className = "cc-palace"; inner.style.cssText = "position:absolute;inset:0"; host.appendChild(inner);
    let modal = null, ended = false;
    const session = { visitIndex, residents: residents.map((r) => r.id) };

    function closeTalk(returnFocus) {
      if (!modal) return;
      const backTo = modal.returnFocus;
      modal.remove(); modal = null;
      if (returnFocus && backTo && backTo.isConnected) backTo.focus();
    }

    function openTalk(npc) {
      if (ended) return;
      const r = npc.resident;
      if (!r) return false;   // a wing sign: fall through to town lines talk
      npc.faceLeft = Palace.faceLeft(npc.at, townApi.state.pos);   // the figure turns toward the walker (spec: greeted)
      if (modal && modal.dataset.resident === r.id) return;   // a second click while open: no second panel
      closeTalk(false);
      const topics = Palace.topicsFor(r, visitIndex);
      modal = document.createElement("div");
      modal.className = "cc-palace-talk";
      modal.dataset.resident = r.id;
      modal.setAttribute("role", "dialog");
      modal.setAttribute("aria-label", `Talk to ${r.name}`);
      modal.style.cssText = "position:absolute;left:50%;top:16%;transform:translateX(-50%);z-index:20;max-width:460px;width:92%;padding:16px";
      modal.returnFocus = document.activeElement;
      const img = r.kind === "tenant" ? `combat/sprites/${r.sprite}/portrait-neutral.png` : Palace.idlePath(r.sprite);
      modal.innerHTML = `<div class="cc-card cc-palace-card"><h3 style="margin:0 0 6px">Talk to ${esc(r.name)}</h3>` +
        `<img src="${esc(img)}" alt="${esc(r.name)}" style="max-width:180px;display:block;margin:0 0 8px" data-palace-portrait>` +
        `<div data-palace-topics>${topics.map((t, i) => `<button type="button" data-palace-topic="${i}" style="display:block;width:100%;text-align:left;margin:6px 0">${esc(t.label)}</button>`).join("")}</div>` +
        `<p class="cc-palace-line cc-muted" aria-live="polite">Choose a topic.</p>` +
        `<button type="button" data-palace-back style="margin-top:6px">Back (Esc)</button></div>`;
      inner.appendChild(modal);
      const portrait = modal.querySelector("[data-palace-portrait]");
      if (portrait) portrait.onerror = () => { portrait.alt = `${r.name}: portrait unavailable`; };
      if (npc.faceLeft) { const portrait = modal.querySelector("[data-palace-portrait]"); if (portrait) portrait.style.transform = "scaleX(-1)"; }   // the portrait faces with the figure
      modal.querySelector("[data-palace-back]").onclick = () => closeTalk(true);
      for (const btn of modal.querySelectorAll("[data-palace-topic]")) {
        btn.onclick = () => {
          const t = topics[Number(btn.dataset.palaceTopic)];
          if (!t) return;
          modal.querySelector(".cc-palace-line").textContent = t.lines[0];
        };
      }
      const first = modal.querySelector("[data-palace-topic]");
      if (first) first.focus();
    }

    function onKey(e) {
      if (ended || !modal) return;
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeTalk(true); }
    }

    function end() {
      if (ended) return; ended = true;
      closeTalk(false);
      townApi.destroy(); open = null;
      removeEventListener("keydown", onKey);
      ctx.back();
    }

    const townApi = ctx.Town.create(inner, {
      town, nav: [{ id: "leave", label: "← Leave Palace" }, ...town.npcs.filter((n) => n.click).map((n) => ({ id: n.id, label: n.name }))],   // a button for each resident: the way to talk without a mouse
      onOpen: (id) => { if (ended) return; if (id === "leave") return end(); const n = town.npcs.find((r) => r.id === id); if (n) openTalk(n); },
      onTalk: (npc) => openTalk(npc),
      title: "Mind Palace", ground: PD.GROUND, spriteUrl, walker: ctx.walker,
      centerOnPlayer: town.SIZE > PD.SIZE,
      startAt: PD.start.at, startFacing: PD.start.facing,
    });
    addEventListener("keydown", onKey);   // window, like town: document never sees window-dispatched keys
    open = { town: townApi, session, openTalk };
    const watch = setInterval(() => { if (ended || !inner.isConnected) { clearInterval(watch); if (!ended) { ended = true; closeTalk(false); townApi.destroy(); removeEventListener("keydown", onKey); if (open && open.town === townApi) open = null; } } }, 1000);
    return open;
  }

  const current = () => open;
  return { mount, current, passedTandems };
});
