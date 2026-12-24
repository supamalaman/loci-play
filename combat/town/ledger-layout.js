"use strict";
// Organize the Ledger House (Mala, 2026-12-23, R-20261223-11: "maybe a little button that says organize, lets you move the
// sections around and then hit save and reload"). The item board's sections are drawn from a saved layout of three lanes:
// the left column, the right column, and the row across the bottom. This file owns the layout rules, the board's frame and
// the Organize mode; ui.js kitBoard() writes what is inside each section and hands it over by id. The ids are the board's
// own names, so the board can move to another page (gemini-ledger-house-jrpg-layout-spec LH1) and keep a player's layout.
//
//   normalize(saved)                      -> a layout holding every section exactly once, whatever was stored
//   place(layout, id, lane, before)       -> the section moved in front of `before` (null: the end of the lane)
//   step(layout, id, dir, stacked)        -> one arrow press; the same layout back when there is nowhere to go
//   board(parts, layout, { organizing })  -> the board's HTML; parts is { id: html }
//   wire(ov, { state, store, redraw, tip })  state.kitDraft is the unsaved layout, and organizing is on while it is set
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatLedgerLayout = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const KEY = "loci:combat:ledger-layout";
  const LANES = ["left", "right", "foot"];
  const LANE_NAMES = { left: "left column", right: "right column", foot: "bottom row" };
  // The standard layout, and the full list of sections. A section added later goes in here; a saved layout that lacks it
  // shows it at the end of the lane named here.
  const STANDARD = { left: ["stash", "gearbag"], right: ["pack", "gear", "care", "pot"], foot: ["sell", "trash"] };
  const TITLES = { stash: "Stash", gearbag: "Stored gear", pack: "Battle pack", gear: "Worn gear", care: "Item care", pot: "Camp kitchen", sell: "Sell for Seeds", trash: "Trash" };
  const ROOMY = ["stash", "gearbag"];   // these areas stretch to fill a short column, so it leaves no hole
  const STACK_AT = "(max-width: 720px)";   // the width combat.css stacks the lanes at

  const copy = (l) => ({ left: l.left.slice(), right: l.right.slice(), foot: l.foot.slice() });
  const laneOf = (l, id) => LANES.find((k) => l[k].includes(id)) || null;
  const same = (a, b) => LANES.every((k) => a[k].join() === b[k].join());

  function normalize(saved) {
    const out = { left: [], right: [], foot: [] }, seen = new Set();
    for (const k of LANES) for (const id of (Array.isArray(saved?.[k]) ? saved[k] : [])) {
      if (typeof id !== "string" || !Object.hasOwn(TITLES, id) || seen.has(id)) continue;
      seen.add(id); out[k].push(id);
    }
    for (const k of LANES) for (const id of STANDARD[k]) if (!seen.has(id)) out[k].push(id);
    return out;
  }

  function place(layout, id, lane, before = null) {
    if (before === id || !laneOf(layout, id) || !LANES.includes(lane)) return layout;
    const next = copy(layout), from = next[laneOf(layout, id)];
    from.splice(from.indexOf(id), 1);
    const at = before === null ? -1 : next[lane].indexOf(before);
    next[lane].splice(at < 0 ? next[lane].length : at, 0, id);
    return next;
  }

  // Wide: up and down move inside a column, left and right change column, and the bottom row is reached by going down past
  // a column's end. Stacked (a phone): the lanes read as one list, so up and down walk that list and nothing goes sideways.
  function step(layout, id, dir, stacked = false) {
    const lane = laneOf(layout, id); if (!lane) return layout;
    const list = layout[lane], i = list.indexOf(id), last = i === list.length - 1;
    const within = (j) => { const next = copy(layout); next[lane].splice(i, 1); next[lane].splice(j, 0, id); return next; };
    if (stacked) {
      const n = LANES.indexOf(lane);
      if (dir === "up") return i > 0 ? within(i - 1) : n > 0 ? place(layout, id, LANES[n - 1]) : layout;
      if (dir === "down") return !last ? within(i + 1) : n < LANES.length - 1 ? place(layout, id, LANES[n + 1], layout[LANES[n + 1]][0] ?? null) : layout;
      return layout;
    }
    if (lane === "foot") {
      if (dir === "left") return i > 0 ? within(i - 1) : layout;
      if (dir === "right") return !last ? within(i + 1) : layout;
      if (dir === "up") return place(layout, id, i < list.length / 2 ? "left" : "right");
      return layout;
    }
    if (dir === "up") return i > 0 ? within(i - 1) : layout;
    if (dir === "down") return !last ? within(i + 1) : place(layout, id, "foot", lane === "left" ? layout.foot[0] ?? null : null);
    const other = dir === "left" ? "left" : dir === "right" ? "right" : lane;
    return other === lane ? layout : place(layout, id, other, layout[other][i] ?? null);
  }

  const stacked = () => typeof matchMedia === "function" && matchMedia(STACK_AT).matches;
  const ARROWS = [["up", "↑", "up"], ["down", "↓", "down"], ["left", "←", "left"], ["right", "→", "right"]];

  function card(id, html, layout, organizing, stack, grow) {
    if (!organizing) return `<div class="cc-kit-sec${grow ? " is-grow" : ""}" data-kit-sec="${id}">${html}</div>`;
    const arrows = ARROWS.filter(([d]) => !stack || d === "up" || d === "down").map(([d, mark, word]) =>
      `<button type="button" data-kit-step="${id}:${d}" aria-label="Move ${TITLES[id]} ${word}" ${step(layout, id, d, stack) === layout ? "disabled" : ""}>${mark}</button>`).join("");
    return `<div class="cc-kit-sec" data-kit-sec="${id}"><div class="cc-kit-grip" draggable="true" data-kit-grip="${id}"><b>${TITLES[id]}</b><span class="cc-kit-arrows">${arrows}</span></div><div class="cc-kit-body" inert>${html}</div></div>`;
  }

  function board(parts, layout, { organizing = false, stack = stacked() } = {}) {
    const lanes = {}, drawn = {};
    for (const k of LANES) {
      const ids = drawn[k] = layout[k].filter((id) => parts[id]);
      const zoned = ids.filter((id) => parts[id].includes("data-kit-zone")), roomy = ids.filter((id) => ROOMY.includes(id));
      const grow = roomy.length ? roomy : zoned.slice(-1);
      lanes[k] = ids.map((id) => card(id, parts[id], layout, organizing, stack, grow.includes(id))).join("");
    }
    const lane = (k, cls) => !drawn[k].length && !organizing ? "" : `<div class="${cls}" data-kit-lane="${k}">${lanes[k] || `<p class="cc-kit-hole">Drop a section here</p>`}</div>`;
    const single = !organizing && (!drawn.left.length || !drawn.right.length);
    const head = organizing
      ? `<p>Drag a section by its title, or use its arrows. Items stay put until you save or cancel.</p><span><button type="button" class="is-main" data-kit-organize="save">Save</button><button type="button" data-kit-organize="cancel">Cancel</button><button type="button" data-kit-organize="reset" title="Back to the standard layout">Reset</button></span>`
      : `<button type="button" data-kit-organize="start" title="Move these sections around">Organize</button>`;
    return `<section class="cc-kit${organizing ? " is-organizing" : ""}${single ? " is-single" : ""}"><div class="cc-kit-head">${head}</div>${lane("left", "cc-kit-col")}${lane("right", "cc-kit-col")}${lane("foot", "cc-kit-salvage")}<p class="cc-kit-said" role="status"></p></section>`;
  }

  function wire(ov, { state, store, redraw, tip }) {
    const kit = ov.querySelector(".cc-kit"); if (!kit) return;
    const show = (focus, said = "") => {
      redraw();
      const now = ov.querySelector(".cc-kit"); if (!now) return;
      now.querySelector(focus)?.focus({ preventScroll: true });
      now.querySelector(".cc-kit-said").textContent = said;
    };
    const leave = () => { state.kitDraft = null; show("[data-kit-organize=start]"); };
    const where = (id) => { const l = state.kitDraft, k = laneOf(l, id); return `${TITLES[id]}: ${LANE_NAMES[k]}, ${l[k].indexOf(id) + 1} of ${l[k].length}.`; };
    const act = {
      start() { state.kitDraft = normalize(store.get(KEY, null)); show("[data-kit-step]:not(:disabled)"); },
      cancel: leave,
      reset() { state.kitDraft = normalize(null); show("[data-kit-organize=reset]", "Standard layout. Save to keep it."); },
      save() {
        // The standard layout is stored as nothing, so a player who never changed it follows the game's own.
        const plain = same(state.kitDraft, normalize(null));
        if (plain) store.remove(KEY);
        else if (!store.set(KEY, state.kitDraft)) return tip("The layout could not be saved.");
        leave(); tip("Layout saved.");
      },
    };
    kit.querySelectorAll("[data-kit-organize]").forEach((b) => { b.onclick = () => act[b.dataset.kitOrganize](); });
    if (!state.kitDraft) return;

    // Nothing in the Ledger House spends, sells or moves an item while the sections are loose. The next redraw undoes this.
    const rest = (el) => { el.inert = true; el.querySelectorAll("button, input, select").forEach((b) => { b.disabled = true; }); };
    kit.querySelectorAll(".cc-kit-body").forEach(rest);
    kit.querySelectorAll(".cc-kit-body [draggable]").forEach((t) => { t.draggable = false; });
    for (const el of kit.parentElement.children) if (el !== kit && el.tagName !== "HEADER") { rest(el); el.classList.add("cc-kit-resting"); }

    const moved = (id, next, focus) => { if (next === state.kitDraft) return; state.kitDraft = next; show(focus, where(id)); };
    kit.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); leave(); } });
    kit.querySelectorAll("[data-kit-step]").forEach((b) => { b.onclick = () => {
      const [id, dir] = b.dataset.kitStep.split(":");
      moved(id, step(state.kitDraft, id, dir, stacked()), `[data-kit-step="${id}:${dir}"]:not(:disabled), [data-kit-sec="${id}"] [data-kit-step]:not(:disabled)`);
    }; });

    let held = null;
    const clear = () => kit.querySelectorAll(".is-before, .is-after, .is-over").forEach((el) => el.classList.remove("is-before", "is-after", "is-over"));
    kit.querySelectorAll("[data-kit-grip]").forEach((g) => {
      g.addEventListener("dragstart", (e) => { held = g.dataset.kitGrip; e.dataTransfer.setData("text/plain", TITLES[held]); e.dataTransfer.effectAllowed = "move"; g.parentElement.classList.add("is-dragging"); });
      g.addEventListener("dragend", () => { held = null; clear(); g.parentElement.classList.remove("is-dragging"); });
    });
    // Where a drop lands: in front of or behind the card under the pointer, or at the lane's end.
    const aim = (lane, e) => {
      const sec = e.target.closest?.("[data-kit-sec]"), k = lane.dataset.kitLane;
      if (!sec) return { k, before: null, mark: lane, cls: "is-over" };
      const r = sec.getBoundingClientRect(), after = k === "foot" && !stacked() ? e.clientX > r.left + r.width / 2 : e.clientY > r.top + r.height / 2;
      const next = sec.nextElementSibling?.dataset.kitSec ?? null;
      return { k, before: after ? next : sec.dataset.kitSec, mark: sec, cls: after ? "is-after" : "is-before" };
    };
    kit.querySelectorAll("[data-kit-lane]").forEach((lane) => {
      lane.addEventListener("dragover", (e) => { if (!held) return; e.preventDefault(); e.dataTransfer.dropEffect = "move"; clear(); const a = aim(lane, e); a.mark.classList.add(a.cls); });
      lane.addEventListener("dragleave", (e) => { if (!lane.contains(e.relatedTarget)) clear(); });
      lane.addEventListener("drop", (e) => { if (!held) return; e.preventDefault(); const id = held, a = aim(lane, e); held = null; clear(); moved(id, place(state.kitDraft, id, a.k, a.before), `[data-kit-sec="${id}"] [data-kit-step]:not(:disabled)`); });
    });
  }

  return { KEY, normalize, place, step, board, wire };
});
