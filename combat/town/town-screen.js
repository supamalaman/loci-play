"use strict";
// The town as one screen (Mala, 2026-12-13, R-20261213-107, -120; muse-town-screen-spec#TS1): buildings in rows, each a button
// with its name and purpose always in view. No walking figure and no side list. This file draws the places and reports the one chosen;
// what each place opens is ui.js's business. The walkable town (town.js) stays for the Pond and the Mind Palace.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatTownScreen = factory();
})(typeof self !== "undefined" ? self : this, function () {
  // THE TOWN IS THESE TWO LISTS (Mala, 2026-12-24, R-20261224-34). One line is one building or one piece of scenery, each its own sprite in
  // web/combat/sprites. To add, remove, move or swap one, edit its line: the page, the arrow keys and the tests
  // follow. One line in tests/town-screen-browser.test.mjs (T-E1) names the approved town on purpose; change it too. A row left empty isn't drawn.
  //   a building: id, name, purpose, art; optional size (1 fills its lot, 0.8 is smaller) and nudge ([right, down] in hundredths of its picture's space).
  //   Five across fit the smallest window and six a wide one; past that, start another row and the town scrolls.
  const ROWS = [
    { name: "Go out", places: [
      { id: "fight", name: "Fight", purpose: "Choose a battle or a rival", art: "objects/building-townhall" },
      { id: "quests", name: "Quests", purpose: "Jobs to take, places to explore", art: "objects/park-fountain" },
      { id: "practice", name: "Practice", purpose: "Drills and lessons", art: "objects/building-office" },
      { id: "courthouse", name: "Courthouse", purpose: "Open cases and the laws", art: "objects/building-courthouse" }] },
    { name: "Get ready", places: [
      { id: "character", name: "Character", purpose: "Your build, concepts and Mind Palace", art: "objects/house-cottage" },
      { id: "gear", name: "Gear & shop", purpose: "Buy, craft, pack and hire help", art: "objects/building-shop" },
      { id: "traits", name: "Traits", purpose: "Change your traits in the Lab", art: "objects/building-warehouse" },
      { id: "archive", name: "Archive", purpose: "Fighters, monsters, tapes, museum", art: "objects/building-museum" }] },
  ];
  //   scenery: art, row (0 is the first), along (its middle: 0 is the row's left end, 100 its right), optional size (1 is a building's height). It stands
  //   behind the buildings, can't be clicked, and is left out of a narrow window. { art: "objects/tree", row: 0, along: 25, size: 0.5 } is a tree between the first two of four.
  const SCENERY = [];
  const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  // Draw the screen in `host`. opts: rows and scenery (the lists above unless given); spriteUrl(key) → image URL; level and seeds for the header; onOpen(id) when a place is chosen.
  // The header's h2 comes first in the host on purpose: a keeper's strip (npc/keeper-ui.js mount) seats itself right after it.
  function create(host, opts = {}) {
    const url = opts.spriteUrl || ((k) => `combat/sprites/${k}.png`), rows = opts.rows || ROWS, scenery = opts.scenery || SCENERY;
    const fit = (p) => p.size == null && !p.nudge ? "" : ` style="transform:translate(${(p.nudge || [0, 0]).map((n) => `${+n}%`).join()}) scale(${+(p.size ?? 1)})"`;
    const thing = (t) => `<img class="cc-place-scenery" alt="" src="${esc(url(t.art))}" style="left:${+t.along}%;height:${100 * (t.size ?? 1)}%">`;
    const place = (p) => `<button type="button" class="cc-place" data-place="${p.id}"><span class="cc-place-art"><img alt="" src="${esc(url(p.art))}"${fit(p)}></span><span class="cc-place-card"><b>${esc(p.name)}</b><small>${esc(p.purpose)}</small></span></button>`;
    const standing = opts.level == null ? "" : `<p class="cc-places-standing">Level ${esc(opts.level)} · ${esc(opts.seeds ?? 0)} Seeds</p>`;
    host.innerHTML = `<div class="cc-places"><header class="cc-places-head"><h2>Loci</h2>${standing}</header>${rows.map((r, y) => !r.places.length ? "" : `<section class="cc-places-row" aria-label="${esc(r.name)}"><h3>${esc(r.name)}</h3><div class="cc-places-lots" style="--lots:${r.places.length}">${r.places.map(place).join("")}<span class="cc-places-scenery" aria-hidden="true">${scenery.filter((t) => t.row === y).map(thing).join("")}</span></div></section>`).join("")}</div>`;
    const screen = host.firstElementChild, lots = [...screen.querySelectorAll(".cc-places-lots")].map((l) => [...l.querySelectorAll(".cc-place")]);
    for (const b of lots.flat()) b.onclick = () => opts.onOpen?.(b.dataset.place);
    const box = (b) => { const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: Math.round(r.top) }; };
    // Up and Down go by where the buildings stand on the page (a narrow window puts two across): the nearest line that way, then the nearest building on it.
    const upDown = (from, way) => { const me = box(from), far = (b) => [Math.abs(box(b).y - me.y), Math.abs(box(b).x - me.x)];
      return lots.flat().filter((b) => way * (box(b).y - me.y) > 1).sort((a, b) => far(a)[0] - far(b)[0] || far(a)[1] - far(b)[1])[0]; };
    screen.addEventListener("keydown", (e) => {   // Tab and Enter are the buttons' own; Left and Right step along the list's row
      const step = ARROWS[e.key], row = lots.find((l) => l.includes(e.target));
      if (!step || !row || e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault(); (step[1] ? upDown(e.target, step[1]) : row[row.indexOf(e.target) + step[0]])?.focus();
    });
    lots[0]?.[0].focus();
    return { destroy() { screen.remove(); } };
  }

  return { ROWS, SCENERY, create };
});
