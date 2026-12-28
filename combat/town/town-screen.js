"use strict";
// The town as one screen (Mala, 2026-12-13, R-20261213-107, -120; muse-town-screen-spec#TS1): buildings in rows, each a button
// with its name and purpose always in view. No walking figure and no side list. This file draws the places and the rooms in them and reports
// the room chosen; how a room opens is ui.js's business (openRoom). The walkable town (town.js) stays for the Pond and the Mind Palace.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("../events/events.js"));
  else root.ConceptCombatTownScreen = factory(root.ConceptCombatEvents);
})(typeof self !== "undefined" ? self : this, function (EVENTS) {
  // THE TOWN IS THESE TWO LISTS (Mala, 2026-12-24, R-20261224-34). One line is one building or one piece of scenery, each its own sprite in
  // web/combat/sprites. To add, remove, move or swap one, edit its line: the page, the arrow keys and the tests
  // follow. One line in tests/town-screen-browser.test.mjs (T-E1) names the approved town on purpose; change it too. A row left empty isn't drawn.
  //   a building: id, name, purpose, art; optional size (1 fills its lot, 0.8 is smaller) and nudge ([right, down] in hundredths of its picture's space).
  //   rooms: what the building opens, one [id, name, note] each. One room opens at once; more show as a list. ui.js openRoom knows every id, and a screen
  //   is in one building only (T-S1). night: its picture after dark, the same shape as art. A building without one gets its art under the night tint, and can
  //   say how its panes light there: windows "dim" for dark glass, "none" for no glass, nothing for bright glass.
  //   Five across fit the smallest window and six a wide one; past that, start another row and the town scrolls.
  const ROWS = [
    { name: "Go out", places: [
      { id: "fight", name: "Fight", purpose: "Choose a battle or a rival", art: "objects/building-townhall", night: "objects/building-townhall-night", rooms: [
        ["scenarios", "Scenarios", "Pick the fight, the foes and the ground"], ["random", "Random Encounter", "Random foes, ground and events"], ["custom", "Custom Game", "Choose your opponent and companion"],
        ["threat", "Threat leaderboard", "Who is strongest, and challenge them"]] },
      { id: "quests", name: "Quests", purpose: "Jobs to take, places to explore", art: "objects/park-fountain", night: "objects/park-fountain-night", rooms: [
        ["board", "Contract Board", "Take a job and work it"], ["dive", "The Pond", "Dive the sunken ruins"], ["square", "Town square", "Play for tips"]] },
      { id: "events", name: "Events", purpose: "Special fights and stories", art: "objects/building-warehouse", rooms: EVENTS.rooms() },   // the list is events/events.js, the same one the front pages open
      { id: "practice", name: "Practice", purpose: "Drills and lessons", art: "objects/building-office", night: "objects/building-office-night", rooms: [["school", "School", "Drills"]] },
      { id: "courthouse", name: "Courthouse", purpose: "Open cases and the laws", art: "objects/building-courthouse", night: "objects/building-courthouse-night", rooms: [
        ["courthouse", "Courthouse", "Laws and open cases"], ["codex", "The Magistrate's Codex", "Traditions, journal and case record"]] }] },
    { name: "Get ready", places: [
      { id: "character", name: "Character", purpose: "Your build, concepts and Mind Palace", art: "objects/house-cottage", night: "objects/house-cottage-night", rooms: [
        ["character", "Build and pack", "Main character, concepts, lenses and items"], ["sheet", "Character sheet", "Fame, skills, body and victories"], ["camp", "The Camp", "Your allies around the fire"],
        ["palace", "Mind Palace", "Visit your summons where they live"], ["save", "Save file", "Export or import your save"]] },
      { id: "gear", name: "Gear & shop", purpose: "Buy, craft, pack and hire help", art: "objects/building-shop", night: "objects/building-shop-night", rooms: [
        ["account", "Ledger House", "Gear, shop, orbs and your purse"], ["hall", "Hiring Hall", "Mercenaries and mediators"], ["workshop", "Workshop", "Three benches"]] },
      { id: "traits", name: "Traits", purpose: "Change your traits in the Lab", art: "objects/building-lab", night: "objects/building-lab-night", rooms: [["lab", "The Lab", "Trait surgery"]] },
      { id: "archive", name: "Archive", purpose: "Fighters, monsters, tapes, museum", art: "objects/building-museum", night: "objects/building-museum-night", rooms: [
        ["library", "Character library", "Every fighter and their build"], ["crews", "Crews", "Who runs with whom"], ["art", "Art library", "The game's art and where it's used"], ["bestiary", "Bestiary", "Monsters and what they do"],
        ["tapes", "Fight Tapes", "Your last battles, newest first"], ["graph", "Concept map", "How the concepts connect"], ["traitWeb", "Trait relationships", "What each trait does to the others"], ["museum", "The Museum", "Gear you cherish, on show"]] }] },
  ];
  //   scenery: art, row (0 is the first), along (its middle: 0 is the row's left end, 100 its right), optional size (1 is a building's height). It stands
  //   behind the buildings, can't be clicked, and is left out of a narrow window. { art: "objects/tree", row: 0, along: 25, size: 0.5 } is a tree between the first two of four.
  const SCENERY = [];
  const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  // The night tint, for scenery and for a building with no night picture: the day picture under one dark blue, its window glass (the blue in it) turned to lamplight.
  // One filter for each way a building's glass is painted: bright, dim (dark glass, so a bright blue flag stays a flag) and none.
  const PANE = { bright: '<feFuncA type="linear" slope="1.2" intercept="-.25"/>', dim: '<feFuncA type="table" tableValues="0 0 0 0 .07 .25 .42 .6 .77 .95 1 1 1 .67 .33 0 0 0 0 0 0"/>', none: '<feFuncA type="linear" slope="0"/>' };
  const night = () => `<svg class="cc-places-night" width="0" height="0" aria-hidden="true">${Object.entries(PANE).map(([id, f]) => `<filter id="ccNight-${id}" color-interpolation-filters="sRGB">
    <feColorMatrix in="SourceGraphic" result="dark" values=".3 .05 0 0 .02  .05 .33 .05 0 .03  .12 .12 .4 0 .1  0 0 0 1 0"/>
    <feColorMatrix in="SourceGraphic" values="0 0 0 0 1  0 0 0 0 .8  0 0 0 0 .38  -2.6 -.6 3.2 0 0"/><feComponentTransfer result="lit">${f}</feComponentTransfer>
    <feComposite in="lit" in2="SourceGraphic" operator="in" result="lamps"/><feMerge><feMergeNode in="dark"/><feMergeNode in="lamps"/></feMerge></filter>`).join("")}</svg>`;

  // Draw the screen in `host`. opts: rows and scenery (the lists above unless given); spriteUrl(key) → image URL; level and seeds for the header; phase "day" or "night";
  // done(id) what a room with nothing new in it says in place of its note; its row can't be pressed;
  // hidden(id) true for a room that isn't open to this player; marked(id) true for a room with something new; at: the place to stand on;
  // onOpen(id) when a room is chosen (a place with no rooms reports itself); onList(id, or null) when a place's list opens or closes.
  // The header's h2 comes first in the host on purpose: a keeper's strip (npc/keeper-ui.js mount) seats itself right after it.
  function create(host, opts = {}) {
    const url = opts.spriteUrl || ((k) => `combat/sprites/${k}.png`), rows = opts.rows || ROWS, scenery = opts.scenery || SCENERY;
    const dark = opts.phase === "night", pic = (p) => esc(url((dark && p.night) || p.art));   // a painted night is never tinted as well
    const fit = (p) => { const css = [p.size == null && !p.nudge ? "" : `transform:translate(${(p.nudge || [0, 0]).map((n) => `${+n}%`).join()}) scale(${+(p.size ?? 1)})`, dark && !p.night ? `filter:url(#ccNight-${p.windows || "bright"})` : ""].filter(Boolean).join(";");
      return css && ` style="${esc(css)}"`; };
    const thing = (t) => `<img class="cc-place-scenery" alt="" src="${esc(url(t.art))}" style="left:${+t.along}%;height:${100 * (t.size ?? 1)}%${dark ? ";filter:url(#ccNight-none)" : ""}">`;
    const roomsOf = (p) => (p.rooms || []).filter(([id]) => !opts.hidden?.(id)), only = (p) => roomsOf(p).length === 1 ? roomsOf(p)[0][0] : null;
    const mark = (ids) => ids.some((id) => opts.marked?.(id)) ? ` <i class="cc-place-new">● New entry</i>` : "";
    const place = (p) => `<button type="button" class="cc-place" data-place="${p.id}" id="${only(p) ? `ccTown-${only(p)}` : `ccPlace-${p.id}`}"><span class="cc-place-art"><img alt="" src="${pic(p)}"${fit(p)}></span><span class="cc-place-card"><b>${esc(p.name)}${mark(roomsOf(p).map(([id]) => id))}</b><small>${esc(p.purpose)}</small></span></button>`;
    const list = (p) => roomsOf(p).length < 2 ? "" : `<section class="cc-rooms" data-rooms="${p.id}" aria-labelledby="ccRooms-${p.id}" hidden><div class="cc-rooms-art"><img alt="" src="${pic(p)}"${fit({ night: p.night, windows: p.windows })}></div><div class="cc-rooms-list"><h3 id="ccRooms-${p.id}">${esc(p.name)}</h3>${
      roomsOf(p).map(([id, name, note]) => `<button type="button" class="cc-room" id="ccTown-${id}" data-room="${id}"${opts.done?.(id) ? " disabled" : ""}><b>${esc(name)}${mark([id])}</b><small>${esc(opts.done?.(id) || note)}</small></button>`).join("")}<button type="button" class="cc-rooms-back">← Town</button></div></section>`;
    const standing = opts.level == null ? "" : `<p class="cc-places-standing">Level ${esc(opts.level)} · ${esc(opts.seeds ?? 0)} Seeds</p>`;
    host.innerHTML = `<div class="cc-places${dark ? " is-night" : ""}">${dark ? night() : ""}<header class="cc-places-head"><h2>Loci</h2>${standing}</header>${rows.map((r, y) => !r.places.length ? "" : `<section class="cc-places-row" aria-label="${esc(r.name)}"><h3>${esc(r.name)}</h3><div class="cc-places-lots" style="--lots:${r.places.length}">${r.places.map(place).join("")}<span class="cc-places-scenery" aria-hidden="true">${scenery.filter((t) => t.row === y).map(thing).join("")}</span></div></section>`).join("")}${rows.flatMap((r) => r.places).map(list).join("")}</div>`;
    const screen = host.firstElementChild, lots = [...screen.querySelectorAll(".cc-places-lots")].map((l) => [...l.querySelectorAll(".cc-place")]);
    const all = rows.flatMap((r) => r.places), button = (id) => lots.flat().find((b) => b.dataset.place === id), lists = [...screen.querySelectorAll(".cc-rooms")];
    // One list at a time, over the rows: the town comes back as it was, on the building just left.
    const turn = (id) => { for (const x of lists) x.hidden = x.dataset.rooms !== id; for (const x of screen.querySelectorAll(".cc-places-row")) x.hidden = !!id; opts.onList?.(id); };
    const back = () => { const open = lists.find((x) => !x.hidden); if (!open) return false; turn(null); button(open.dataset.rooms).focus(); return true; };
    for (const b of lots.flat()) b.onclick = () => { const p = all.find((x) => x.id === b.dataset.place), rs = roomsOf(p);
      if (rs.length < 2) return opts.onOpen?.(rs.length ? rs[0][0] : p.id); turn(p.id); screen.querySelector(`[data-rooms="${p.id}"] .cc-room:not([disabled])`).focus(); };
    for (const b of screen.querySelectorAll(".cc-room")) b.onclick = () => opts.onOpen?.(b.dataset.room);
    for (const b of screen.querySelectorAll(".cc-rooms-back")) b.onclick = back;
    const box = (b) => { const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: Math.round(r.top) }; };
    // Up and Down go by where the buildings stand on the page (a narrow window puts two across): the nearest line that way, then the nearest building on it.
    const upDown = (from, way) => { const me = box(from), far = (b) => [Math.abs(box(b).y - me.y), Math.abs(box(b).x - me.x)];
      return lots.flat().filter((b) => way * (box(b).y - me.y) > 1).sort((a, b) => far(a)[0] - far(b)[0] || far(a)[1] - far(b)[1])[0]; };
    screen.addEventListener("keydown", (e) => {   // Tab and Enter are the buttons' own; Left and Right step along the row, Up and Down through a list of rooms, Escape closes it
      const step = ARROWS[e.key], row = lots.find((l) => l.includes(e.target)), open = lists.find((x) => !x.hidden);
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (open && e.key === "Escape") { e.preventDefault(); e.stopPropagation(); return void back(); }
      if (open && step?.[1] && open.contains(e.target)) { const bs = [...open.querySelectorAll("button:not([disabled])")]; e.preventDefault(); return void bs[bs.indexOf(e.target) + step[1]]?.focus(); }
      if (!step || !row) return;
      e.preventDefault(); (step[1] ? upDown(e.target, step[1]) : row[row.indexOf(e.target) + step[0]])?.focus();
    });
    (button(opts.at) || lots.flat()[0])?.focus();
    return { back, destroy() { screen.remove(); } };
  }

  return { ROWS, SCENERY, create };
});
