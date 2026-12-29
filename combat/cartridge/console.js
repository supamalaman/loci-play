"use strict";
// The Loci Console (claude-loci-cartridge-spec 3.3): plays one cartridge file. Our own machine, not an emulator.
// A cartridge is plain data. check() reads all of it before it runs, and no part of it can be code or point outside the file.
//
// THE CARTRIDGE
//   { format: 1, id, title, start: { map, x, y },
//     tiles:     [{ c: [four colours of PALETTE], b: "32 hex digits" }]   8 x 8, two bits a pixel; a first colour of null is clear
//     sprites:   { name: { w, h, frames: [[tile, ...]], faces?, right?, act?, hurt? } }  w and h in tiles; faces: { d: [frame, ...], u, r, l? }, left is right turned round; right: drawn facing right;
//                                                                     act, hurt: the frame shown in a bout as it acts, or is hit; the rest loop
//     blocks:    [{ t: [four tiles], solid? }]                            16 x 16, the ground you walk on
//     maps:      { name: { town?, rows: [[block, ...]], things?, doors?, spots? } }
//                  things: [{ id, sprite, x, y, wide?, solid?, steps?, when?, unless? }]   wide: cells across; when, unless: a name given
//                  doors:  [{ x, y, to: { map, x, y } }]        spots: [{ x, y, steps, when?, unless? }]   run when you step there
//     creatures: { id: { name, concept, hp, speed, sprite, moves: [id, ...] } }, moves: { id: { name, concept, power, uses } } }
//   A step is one of   { say: "words" }   { move: "me" or a thing's id, path: "UDLR" }   { give: "a name", n? } or { give: { creature: id } }
//                      { check: "a name", then: [steps], else?: [steps] }   { battle: [creature ids], won?: [steps], lost?: [steps] }
//
// THE MACHINE   open(cart, { graph, party, given, roll, calm }) -> { state, press(b), hold(b, down), tick(), draw(pixels), words(), take() }
//   b is one of up down left right a b. tick() is a sixtieth of a second. draw() fills W x H colour numbers. words() is what is on screen, for
//   a screen reader. take() empties the list of what happened: { type: "bout", result }, { type: "town", map } or { type: "quit" }.
//   Losing a bout costs nothing: you wake in the last town with your creatures healed. calm: no sliding, no bobbing.
// THE SCREEN    mount(host, cart, { ...the same, onEvent, onClose }) -> { machine, close() }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./rules.js"));
  else root.ConceptCombatConsole = factory(root.ConceptCombatCartridgeRules);
})(typeof self !== "undefined" ? self : this, function (Rules) {
  const W = 160, H = 144, CELL = 16, LIMIT = 2 * 1024 * 1024;   // LIMIT: console, cartridges and art together (Mala, R-20261224-28)
  // Sixteen colours of plants native to Hawaiʻi (Mala, R-20261225-79; the look approved in R-20261225-80). Chosen by Spokeshave CU.
  const PALETTE = [
    ["Hāpuʻu trunk", "#1c1519"], ["Koʻoloaʻula flower", "#74173a"], ["ʻŌhiʻa lehua flower", "#cf2a30"], ["Wiliwili flower", "#ee8a4c"],
    ["Koa heartwood", "#5f3220"], ["ʻIliahi heartwood", "#b27a4c"], ["ʻIlima flower", "#f0a324"], ["Maʻo hau hele flower", "#f8dc50"],
    ["Loulu frond in shade", "#1d4638"], ["Koa leaf", "#3c7a3e"], ["Palapalai new frond", "#86b94a"], ["ʻĀhinahina leaf", "#b4c8bf"],
    ["Hāhā flower", "#46285f"], ["ʻUkiʻuki berry", "#3f57b5"], ["Pōhinahina flower", "#8e93dc"], ["Maiapilo flower", "#f8f3e2"],
  ].map(([name, hex]) => ({ name, hex }));
  const INK = 0, RED = 2, BARK = 4, LEAF = 9, LAWN = 10, SILVER = 11, SKY = 14, PAPER = 15;

  // ── letters: 3 x 5, one digit a row, the lettering of the approved sample. A macron is drawn over its vowel. ──
  const FONT = { A: "25755", B: "65656", C: "34443", D: "65556", E: "74647", F: "74644", G: "34553", H: "55755", I: "72227", J: "11152", K: "55655", L: "44447", M: "57755", N: "65555",
    O: "25552", P: "65644", Q: "25563", R: "65655", S: "34216", T: "72222", U: "55557", V: "55552", W: "55775", X: "55255", Y: "55222", Z: "71247",
    0: "25552", 1: "26227", 2: "61247", 3: "61216", 4: "55711", 5: "74616", 6: "34752", 7: "71222", 8: "25252", 9: "25316",
    " ": "00000", "!": "22202", "?": "61202", ".": "00002", ",": "00024", ":": "02020", ";": "02024", "-": "00700", "+": "02720", "=": "07070", "/": "11244", "%": "51245", "&": "25257",
    "(": "12221", ")": "42224", ">": "42124", "<": "12421", "'": "22000", "ʻ": "12000", '"': "55000", "·": "00200" };
  const plain = (text) => String(text).replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/…/g, "...").replace(/[–—]/g, "-").toUpperCase().normalize("NFD");
  const BAR = "\u0304", letters = (text) => [...plain(text)].filter((ch) => ch !== BAR).length;
  const LINE = 36;   // letters across the text box
  function wrap(text, width = LINE, lines = 4) {
    const pages = [[""]];
    for (const word of String(text).split(/\s+/).filter(Boolean)) {
      let page = pages.at(-1); const line = page.at(-1), joined = line ? `${line} ${word}` : word;
      if (letters(joined) <= width) { page[page.length - 1] = joined; continue; }
      if (page.length === lines) pages.push(page = []);
      page.push(word);
    }
    return pages;
  }

  // ── check: everything wrong with a cartridge, as sentences. An empty list means it can be played. ──
  const STEP = { say: [], move: ["path"], give: ["n"], check: ["then", "else"], battle: ["won", "lost"] };
  const SHAPE = { cart: ["format", "id", "title", "start", "tiles", "sprites", "blocks", "maps", "creatures", "moves"], sprite: ["w", "h", "frames", "faces", "right", "act", "hurt"], map: ["town", "rows", "things", "doors", "spots"],
    thing: ["id", "sprite", "x", "y", "wide", "solid", "steps", "when", "unless"], door: ["x", "y", "to"], spot: ["x", "y", "steps", "when", "unless"], creature: ["name", "concept", "hp", "speed", "sprite", "moves"], move: ["name", "concept", "power", "uses"] };
  function check(cart, opts) { try { return faults(cart, opts); } catch (e) { return [`cartridge: too broken to read (${e.message})`]; } }
  function faults(cart, { concepts = null } = {}) {
    const bad = [], no = (where, what) => bad.push(`${where}: ${what}`), whole = (n, from = 0, to = Infinity) => Number.isInteger(n) && n >= from && n <= to;
    const rec = (v) => v && typeof v === "object" && !Array.isArray(v), rows = (v) => (Array.isArray(v) ? v : []), has = (o, k) => rec(o) && Object.hasOwn(o, k);
    if (!rec(cart) || cart.format !== 1) return ["cartridge: not a format 1 cartridge"];
    const only = (where, o, keys) => { for (const k of Object.keys(o)) if (!keys.includes(k)) no(where, `doesn't know "${k}"`); };
    const said = (where, text, most = Infinity) => { if (typeof text !== "string" || !text.trim()) return no(where, "has no words"); if (letters(text) > most || text.split(/\s+/).some((w) => letters(w) > LINE)) no(where, "is too long for the screen"); for (const ch of new Set(plain(text).replace(/\s/g, " "))) if (ch !== BAR && !Object.hasOwn(FONT, ch)) no(where, `can't write "${ch}"`); };
    only("cartridge", cart, SHAPE.cart); said("title", cart.title);
    for (const k of ["sprites", "maps", "creatures", "moves"]) if (!rec(cart[k])) { no(k, "is missing"); return bad; }
    rows(cart.tiles).forEach((t, i) => { if (!Array.isArray(t?.c) || t.c.length !== 4 || !t.c.every((c, n) => (c === null && n === 0) || whole(c, 0, 15)) || !/^[0-9a-f]{32}$/.test(t.b)) no(`tile ${i}`, "needs four colours of the sixteen and 32 hex digits"); });
    const tile = (n) => whole(n, 0, rows(cart.tiles).length - 1);
    for (const [name, s] of Object.entries(cart.sprites)) {
      if (!rec(s)) { no(`sprite ${name}`, "is empty"); continue; }
      only(`sprite ${name}`, s, SHAPE.sprite); const frames = rows(s.frames);
      if (!whole(s.w, 1, 8) || !whole(s.h, 1, 8) || !frames.length || !frames.every((f) => Array.isArray(f) && f.length === s.w * s.h && f.every(tile))) no(`sprite ${name}`, "its frames don't fit its size");
      if (s.faces) for (const d of ["d", "u", "r", ...(s.faces.l ? ["l"] : [])]) if (!rows(s.faces[d]).length || !s.faces[d].every((f) => whole(f, 0, frames.length - 1))) no(`sprite ${name}`, `has no frame facing "${d}"`);
      for (const pose of ["act", "hurt"]) if (s[pose] !== undefined && (!whole(s[pose], 1, frames.length - 1))) no(`sprite ${name}`, `its "${pose}" isn't a frame after the first`);
    }
    rows(cart.blocks).forEach((b, i) => { if (!Array.isArray(b?.t) || b.t.length !== 4 || !b.t.every((n) => tile(n) && cart.tiles[n].c?.[0] !== null)) no(`block ${i}`, "needs four tiles with no clear in them"); });
    const inside = (to) => { const m = cart.maps[to?.map]; return !!m && whole(to.y, 0, rows(m.rows).length - 1) && whole(to.x, 0, rows(m.rows[0]).length - 1); };
    const open = (to) => inside(to) && !cart.blocks[cart.maps[to.map].rows[to.y][to.x]]?.solid && !rows(cart.maps[to.map].things).some((t) => covers(t, to.x, to.y) && t.solid !== false);
    const steps = (where, list, map) => {
      if (!Array.isArray(list)) return no(where, "its steps aren't a list");
      list.forEach((s, i) => {
        const at = `${where}, step ${i + 1}`, kinds = rec(s) ? Object.keys(STEP).filter((k) => has(s, k)) : [];
        if (kinds.length !== 1) return no(at, "isn't one of say, move, give, check, battle");
        const [k] = kinds; only(at, s, [k, ...STEP[k]]);
        if (k === "say") said(at, s.say);
        if (k === "move" && (!/^[UDLR]+$/.test(s.path) || !(s.move === "me" || rows(map.things).some((t) => t.id === s.move)))) no(at, "moves nobody on this map, or by no path");
        if (k === "give" && !(typeof s.give === "string" && s.give && (s.n == null || whole(s.n, 1))) && !(rec(s.give) && has(cart.creatures, s.give.creature))) no(at, "gives nothing it knows");
        if (k === "check") { if (typeof s.check !== "string" || !s.check) no(at, "checks nothing"); steps(at, s.then, map); if (s.else) steps(at, s.else, map); }
        if (k === "battle") { if (!rows(s.battle).length || !s.battle.every((c) => has(cart.creatures, c))) no(at, "fights a creature it doesn't know"); for (const end of ["won", "lost"]) if (s[end]) steps(at, s[end], map); }
      });
    };
    if (!Object.keys(cart.maps).length) no("maps", "there are none");
    for (const [name, m] of Object.entries(cart.maps)) {
      const at = `map ${name}`, wide = rows(m?.rows?.[0]).length;
      if (!wide || !m.rows.every((r) => Array.isArray(r) && r.length === wide && r.every((n) => whole(n, 0, rows(cart.blocks).length - 1)))) { no(at, "its rows aren't one even grid of blocks"); continue; }
      only(at, m, SHAPE.map); const ids = new Set();
      const lists = ["things", "doors", "spots"];
      for (const k of lists) if (has(m, k) && !Array.isArray(m[k])) no(at, `its ${k} must be a list`);
      const lost = lists.filter((k) => rows(m[k]).some((o) => !rec(o))); if (lost.length) { no(at, `has an empty place in its ${lost.join(" and ")}`); continue; }
      for (const t of rows(m.things)) {
        only(`${at}, ${t.id}`, t, SHAPE.thing); if (!t.id || t.id === "me" || ids.has(t.id)) no(at, `needs its own name for "${t.id}"`); ids.add(t.id);
        if (!has(cart.sprites, t.sprite) || !inside({ map: name, x: t.x, y: t.y })) no(`${at}, ${t.id}`, "has no picture, or stands off the map");
        if (t.wide !== undefined && !whole(t.wide, 1, wide - t.x)) no(`${at}, ${t.id}`, "its width isn't a whole number of cells on the map");
        if (t.steps) steps(`${at}, ${t.id}`, t.steps, m);
      }
      for (const d of rows(m.doors)) only(`${at}, the door at ${d.x},${d.y}`, d, SHAPE.door);
      for (const d of rows(m.doors)) if (!inside({ map: name, x: d.x, y: d.y }) || !open(d.to)) no(`${at}, the door at ${d.x},${d.y}`, "leads nowhere you can stand");
      for (const s of rows(m.spots)) { only(`${at}, the spot at ${s.x},${s.y}`, s, SHAPE.spot); if (!inside({ map: name, x: s.x, y: s.y })) no(at, "a spot is off the map"); steps(`${at}, the spot at ${s.x},${s.y}`, s.steps, m); }
    }
    if (!bad.length && !open(cart.start)) no("start", "isn't somewhere you can stand");
    for (const [id, c] of Object.entries(cart.creatures)) {
      const at = `creature ${id}`; if (!rec(c)) { no(at, "is empty"); continue; }
      only(at, c, SHAPE.creature); said(at, c.name, 17);
      if (!whole(c.hp, 1) || !whole(c.speed, 0) || !has(cart.sprites, c.sprite)) no(at, "needs health, speed and a picture");
      if (!rows(c.moves).length || c.moves.length > 4 || !c.moves.every((m) => has(cart.moves, m))) no(at, "needs one to four moves");
      if (concepts && !has(concepts, c.concept)) no(at, `isn't a concept: "${c.concept}"`);
    }
    for (const [id, m] of Object.entries(cart.moves)) {
      const at = `move ${id}`; if (!rec(m)) { no(at, "is empty"); continue; }
      only(at, m, SHAPE.move); said(at, m.name, 24); if (!whole(m.power, 1) || !whole(m.uses, 1)) no(at, "needs power and uses");
      if (concepts && !has(concepts, m.concept)) no(at, `isn't a concept: "${m.concept}"`);
    }
    return bad;
  }
  const covers = (t, x, y) => t?.y === y && x >= t.x && x < t.x + (t.wide || 1);

  // ── the machine ──
  const WAY = { up: [0, -1, "u"], down: [0, 1, "d"], left: [-1, 0, "l"], right: [1, 0, "r"] }, PATH = { U: "up", D: "down", L: "left", R: "right" };
  function open(cart, { graph = { opposition: [], composition: [] }, party = [], given = {}, roll = Math.random, calm = false } = {}) {
    const bad = check(cart); if (bad.length) throw new Error(`This cartridge can't be played. ${bad.slice(0, 5).join("; ")}`);
    const times = Rules.chart(graph), held = [], events = [], tiles = cart.tiles.map(pixelsOf);
    const s = { map: cart.start.map, x: cart.start.x, y: cart.start.y, dir: "d", slide: null, home: null, given: { ...given }, party: party.map((c) => ({ ...c, uses: { ...c.uses } })),
      moved: {}, todo: [], page: null, bout: null, pause: null, t: 0, stepped: 0, over: false };
    const map = () => cart.maps[s.map], told = (o) => (!o.when || s.given[o.when] > 0) && (!o.unless || !(s.given[o.unless] > 0));
    const things = () => (map().things || []).filter(told).map((t) => ({ ...t, dir: "d", ...s.moved[`${s.map}/${t.id}`] }));
    const blocked = (x, y) => { const row = map().rows[y]; return row?.[x] == null || !!cart.blocks[row[x]].solid || things().some((t) => t.solid !== false && covers(t, x, y)); };
    const arrive = (to) => { Object.assign(s, { map: to.map, x: to.x, y: to.y, slide: null }); if (map().town) { s.home = { map: to.map, x: to.x, y: to.y }; s.party = Rules.heal(cart, s.party); events.push({ type: "town", map: to.map }); } };
    const run = (steps) => { s.todo = [...(steps || []), ...s.todo]; next(); };
    const say = (text) => { s.page = { pages: wrap(text), at: 0 }; };
    const slide = (who, dir) => {   // who: "me" or a thing's id. A path goes where its author sent it, but never off the map
      const [dx, dy, face] = WAY[dir], key = `${s.map}/${who}`, at = who === "me" ? s : things().find((t) => t.id === who); if (!at) return;   // not here now: hidden, or you woke up somewhere else
      const x = at.x + dx, y = at.y + dy, stays = map().rows[y]?.[x] == null;
      const to = stays ? { dir: face } : { x, y, dir: face };
      if (who === "me") Object.assign(s, to); else s.moved[key] = { x: at.x, y: at.y, ...s.moved[key], ...to };
      s.slide = stays || calm ? null : { who, dx, dy, left: CELL };
    };
    function next() {   // the next authored step, until one has to be waited for
      while (!s.page && !s.bout && !s.slide && s.todo.length) {
        const step = s.todo.shift();
        if (step.say) say(step.say);
        else if (step.move) { const [first, ...rest] = step.path; if (rest.length) s.todo.unshift({ ...step, path: rest.join("") }); slide(step.move, PATH[first]); }
        else if (step.give) { if (step.give.creature) s.party.push(Rules.creature(cart, step.give.creature)); else s.given[step.give] = (s.given[step.give] || 0) + (step.n || 1); }
        else if (step.check) s.todo.unshift(...((s.given[step.check] > 0 ? step.then : step.else) || []));
        else if (step.battle && Rules.standing(s.party) >= 0) s.bout = { ...Rules.start(cart, s.party, step.battle), step, list: "menu", pick: 0, beats: [{ text: `${cart.creatures[step.battle[0]].name} wants a bout!` }] };
      }
    }
    function endBout(result) {
      const { step } = s.bout; s.bout = null; events.push({ type: "bout", result });
      if (result === "lost") { s.party = Rules.heal(cart, s.party); arrive(s.home || cart.start); s.todo = []; }
      run(result === "left" ? [] : step[result]);
    }
    // what the bout's box offers: [label, note, act]. An act that returns false leaves the list as it is.
    function choices() {
      const b = s.bout, me = b.mine[b.at], play = (pick) => () => { b.beats = Rules.turn(cart, b, pick, times, roll); if (!b.beats.length) return false; b.list = "menu"; b.pick = 0; }, go = (list) => () => { b.list = list; b.pick = 0; };
      if (b.list === "moves") return Rules.usable(me).length ? Object.keys(me.uses).map((m) => [cart.moves[m].name, `${me.uses[m]}/${cart.moves[m].uses}`, play({ move: m })]) : [[Rules.STRIKE.name, "", play({ strike: true })]];
      if (b.list === "party") return b.mine.map((c, i) => [cart.creatures[c.id].name, i === b.at ? "out" : `${c.hp}/${cart.creatures[c.id].hp}`, play({ swap: i })]);
      return [["Technique", "", go("moves")], ["Switch", "", go("party")], ["Leave", "", () => endBout("left")]];
    }
    const quit = () => { s.over = true; events.push({ type: "quit" }); };
    const PAUSE = [["Keep playing", () => { s.pause = null; }], ["Quit", quit]];
    const around = (n, list) => (n + list.length) % list.length;

    function press(b) {
      if (s.over) return;
      if (s.pause) { if (b === "b") s.pause = null; else if (b === "a") PAUSE[s.pause.pick][1](); else if (b === "up" || b === "down") s.pause.pick = around(s.pause.pick + WAY[b][1], PAUSE); return; }
      if (b === "b") { if (s.bout && !s.bout.beats.length && s.bout.list !== "menu") { s.bout.list = "menu"; s.bout.pick = 0; } else { s.pause = { pick: 0 }; held.length = 0; } return; }
      if (s.page) { if (b === "a" && ++s.page.at >= s.page.pages.length) { s.page = null; next(); } return; }
      if (s.bout) {
        const bout = s.bout;
        if (bout.beats.length) { if (b === "a") { bout.beats.shift(); if (!bout.beats.length && bout.over) endBout(bout.over); } return; }
        const list = choices(); if (b === "up" || b === "down") bout.pick = around(bout.pick + WAY[b][1], list); else if (b === "a") list[bout.pick][2](); return;
      }
      if (s.slide || s.todo.length) return;
      if (b === "a") { const [dx, dy] = Object.values(WAY).find((w) => w[2] === s.dir), t = things().find((q) => covers(q, s.x + dx, s.y + dy)); if (t?.steps) run(t.steps); return; }
      walk(b);
    }
    function walk(b) {
      const [dx, dy, face] = WAY[b]; s.dir = face; s.stepped = s.t; if (blocked(s.x + dx, s.y + dy)) return;
      slide("me", b); s.landed = true; if (calm) land();
    }
    function land() {   // a step you took yourself is over: a door, then a spot
      s.landed = false; const door = (map().doors || []).find((d) => d.x === s.x && d.y === s.y); if (door) return arrive(door.to);
      const spot = (map().spots || []).find((q) => q.x === s.x && q.y === s.y && told(q)); if (spot) run(spot.steps);
    }
    function hold(b, down) { const i = held.indexOf(b); if (i >= 0) held.splice(i, 1); if (down && WAY[b]) held.unshift(b); }
    function tick() {
      if (s.over || s.pause) return; s.t += 1;
      if (s.slide && (s.slide.left -= 1) <= 0) { s.slide = null; if (s.landed) land(); else next(); }
      if (!s.slide && !s.page && !s.bout && !s.todo.length && held.length && s.t - s.stepped >= CELL) walk(held[0]);
    }

    // ── drawing: every pixel is the number of one of the sixteen colours ──
    function draw(px) {
      const box = (x, y, w, h, c) => { for (let j = Math.max(0, y); j < Math.min(H, y + h); j++) px.fill(c, j * W + Math.max(0, x), j * W + Math.max(0, Math.min(W, x + w))); };
      const put = (n, x, y, flip) => { const t = tiles[n]; for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { const c = t[j * 8 + (flip ? 7 - i : i)], X = x + i, Y = y + j; if (c !== null && X >= 0 && X < W && Y >= 0 && Y < H) px[Y * W + X] = c; } };
      const sprite = (name, x, y, { dir = null, moving = false, flip = false, pose = null } = {}) => { const q = cart.sprites[name], turned = !!(dir === "l" && q.faces && !q.faces.l), set = (dir && q.faces?.[turned ? "r" : dir]) || q.frames.map((_, i) => i).filter((i) => i !== q.act && i !== q.hurt), f = q.frames[pose !== null && q[pose] !== undefined ? q[pose] : calm || (dir && q.faces && !moving) ? set[0] : set[Math.floor(s.t / (moving ? 8 : 24)) % set.length]];
        f.forEach((n, i) => put(n, x + 8 * (flip !== turned ? q.w - 1 - i % q.w : i % q.w), y + 8 * Math.floor(i / q.w), flip !== turned)); };
      const text = (words, x, y, c) => { for (const ch of plain(words)) { if (ch === BAR) { box(x - 4, y - 2, 3, 1, c); continue; } [...FONT[ch]].forEach((v, j) => { for (let i = 0; i < 3; i++) if ((v >> (2 - i)) & 1) box(x + i, y + j, 1, 1, c); }); x += 4; } };
      const frame = (x, y, w, h) => { box(x, y, w, h, PAPER); box(x + 1, y + 1, w - 2, h - 2, INK); box(x + 2, y + 2, w - 4, h - 4, PAPER); };
      const list = (rows, pick, y, room) => { const from = Math.max(0, Math.min(pick - room + 1, rows.length - room)); rows.slice(from, from + room).forEach(([label, note], i) => { const on = from + i === pick, c = on ? RED : BARK; if (on) text(">", 8, y + i * 8, c); text(label, 16, y + i * 8, c); if (typeof note === "string") text(note, 152 - 4 * letters(note), y + i * 8, c); }); };
      if (s.bout) {
        const b = s.bout, beat = b.beats[0] || null, mine = b.mine[beat?.at ?? b.at], foe = b.foes[beat?.foe ?? b.foe], hp = [beat?.mine ?? mine.hp, beat?.theirs ?? foe.hp], shake = (who) => (!calm && beat?.hit === who && s.t % 8 < 4 ? 2 : 0);
        box(0, 0, W, 44, SKY); for (let y = 16; y < 34; y += 4) box(0, y, W, 2, PAPER);
        for (let x = 0; x < W; x++) { const top = 44 - Math.max(2, Math.round(26 - Math.abs(x - 118) * 0.45), Math.round(16 - Math.abs(x - 34) * 0.3)); box(x, top, 1, 44 - top, SILVER); }
        box(0, 44, W, 52, LAWN); for (const [cx, cy, rx] of [[118, 66, 28], [40, 93, 30]]) for (let y = -4; y <= 4; y++) { const w = Math.round(rx * Math.sqrt(1 - (y * y) / 20)); box(cx - w, cy + y, w * 2, 1, LEAF); }
        const stand = (one, cx, foot, who, toRight) => { const q = cart.sprites[cart.creatures[one.id].sprite]; if (beat?.falls !== who) sprite(cart.creatures[one.id].sprite, cx - q.w * 4 + shake(who), foot - q.h * 8, { flip: toRight !== !!q.right, pose: beat?.acts === who ? "act" : beat?.hit === who ? "hurt" : null }); };
        stand(foe, 118, 68, "foe", false); stand(mine, 40, 95, "mine", true);
        [[foe, hp[1], 4, 4], [mine, hp[0], 80, 72]].forEach(([one, left, x, y]) => { const k = cart.creatures[one.id]; frame(x, y, 76, 20); text(k.name.slice(0, 17), x + 5, y + 5, INK); box(x + 4, y + 13, 68, 3, INK); box(x + 5, y + 14, Math.ceil(66 * left / k.hp), 1, left * 4 > k.hp ? LAWN : RED); });
        frame(0, 96, W, 48); if (beat) wrap(beat.text)[0].forEach((l, i) => text(l, 8, 104 + i * 8, INK)); else list(choices(), b.pick, 102, 5);
      } else {
        const rows = map().rows, off = s.slide ? s.slide.left : 0, mine = s.slide?.who === "me" ? off : 0, wide = rows[0].length * CELL, tall = rows.length * CELL;
        const mx = s.x * CELL - (mine && s.slide.dx * mine), my = s.y * CELL - (mine && s.slide.dy * mine), view = (at, all, size) => (all <= size ? -Math.floor((size - all) / 2) : Math.max(0, Math.min(all - size, at - size / 2 + 8)));
        const cx = view(mx, wide, W), cy = view(my, tall, H); px.fill(INK);
        for (let y = Math.max(0, Math.floor(cy / CELL)); y < rows.length && y * CELL < cy + H; y++) for (let x = Math.max(0, Math.floor(cx / CELL)); x < rows[0].length && x * CELL < cx + W; x++) cart.blocks[rows[y][x]].t.forEach((n, i) => put(n, x * CELL - cx + 8 * (i % 2), y * CELL - cy + 8 * (i >> 1)));
        const all = things().map((t) => { const go = s.slide?.who === t.id ? off : 0; return { ...t, px: t.x * CELL - (go && s.slide.dx * go), py: t.y * CELL - (go && s.slide.dy * go), moving: !!go }; });
        if (cart.sprites.me) all.push({ sprite: "me", px: mx, py: my, dir: s.dir, moving: !!mine });
        for (const t of all.sort((a, b) => a.py - b.py)) { const q = cart.sprites[t.sprite]; sprite(t.sprite, t.px - cx + ((t.wide || 1) * CELL - q.w * 8) / 2, t.py - cy + CELL - q.h * 8, t); }
        if (s.page) { frame(0, 100, W, 44); s.page.pages[s.page.at].forEach((l, i) => text(l, 8, 108 + i * 8, INK)); if (calm || s.t % 40 < 26) text(">", 150, 136, RED); }
      }
      if (s.pause) { frame(38, 52, 84, 36); PAUSE.forEach(([label], i) => { if (i === s.pause.pick) text(">", 46, 62 + i * 10, RED); text(label, 54, 62 + i * 10, i === s.pause.pick ? RED : BARK); }); }
      return px;
    }
    function words() {
      if (s.pause) return `Paused. ${PAUSE[s.pause.pick][0]}`;
      if (s.page) return s.page.pages[s.page.at].join(" ");
      if (s.bout) { const [label, note] = s.bout.beats.length ? [s.bout.beats[0].text] : choices()[s.bout.pick]; return note ? `${label}, ${note}` : label; }
      return "";
    }
    if (map().town) arrive(cart.start);
    return { state: s, press, hold, tick, draw, words, take: () => events.splice(0) };
  }
  function pixelsOf({ c, b }) { const out = []; for (let i = 0; i < 32; i += 4) { const row = parseInt(b.slice(i, i + 4), 16); for (let p = 7; p >= 0; p--) out.push(c[(row >> (p * 2)) & 3]); } return out; }

  // ── the screen: whole-number scaling, keys, and buttons where there is no keyboard ──
  const KEYS = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", w: "up", s: "down", a: "left", d: "right", z: "a", Enter: "a", x: "b", Escape: "b" };
  const CSS = `.loci-console{position:fixed;inset:0;z-index:10000;display:grid;place-content:center;justify-items:center;gap:14px;background:#0b080a;touch-action:none;user-select:none}
.loci-console canvas{image-rendering:pixelated;display:block}.loci-console:focus{outline:none}
.loci-console .said{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.loci-console .pad{display:none;width:min(100vw,420px);justify-content:space-between;align-items:center;padding:0 16px;box-sizing:border-box}
.loci-console .ways{display:grid;grid-template-columns:repeat(3,48px);grid-template-rows:repeat(3,48px)}.loci-console .acts{display:flex;gap:14px}
.loci-console button{min-width:48px;min-height:48px;border:2px solid #b4c8bf;border-radius:10px;background:#1d4638;color:#f8f3e2;font:700 18px system-ui}
.loci-console .acts button{width:64px;height:64px;border-radius:50%}.loci-console button.on{background:#3c7a3e}
@media (pointer:coarse){.loci-console .pad{display:flex}}`;
  function mount(host, cart, { onEvent = () => {}, onClose = () => {}, ...opts } = {}) {
    const doc = host.ownerDocument, win = doc.defaultView, make = (tag, props = {}, ...kids) => { const el = Object.assign(doc.createElement(tag), props); el.append(...kids); return el; };
    const machine = open(cart, { calm: win.matchMedia("(prefers-reduced-motion: reduce)").matches, ...opts });
    const canvas = make("canvas", { width: W, height: H }), said = make("div", { className: "said" }), ways = make("div", { className: "ways" }), acts = make("div", { className: "acts" });
    said.setAttribute("aria-live", "polite"); canvas.setAttribute("aria-hidden", "true");
    const press = (b, down) => { if (down) machine.press(b); machine.hold(b, down); };
    const button = (b, label, name, cell) => { const el = make("button", { type: "button", textContent: label }); el.setAttribute("aria-label", name); el.dataset.b = b; if (cell) el.style.gridArea = cell;
      el.addEventListener("pointerdown", (e) => { e.preventDefault(); el.classList.add("on"); press(b, true); }); for (const end of ["pointerup", "pointerleave", "pointercancel"]) el.addEventListener(end, () => { el.classList.remove("on"); machine.hold(b, false); }); return el; };
    ways.append(button("up", "▲", "Up", "1/2"), button("left", "◀", "Left", "2/1"), button("right", "▶", "Right", "2/3"), button("down", "▼", "Down", "3/2")); acts.append(button("b", "B", "Back or pause"), button("a", "A", "Yes or talk"));
    const pad = make("div", { className: "pad" }, ways, acts), box = make("div", { className: "loci-console", tabIndex: -1 }, make("style", { textContent: CSS }), canvas, said, pad);
    box.setAttribute("role", "application"); box.setAttribute("aria-label", `${cart.title}, on the Loci Console`);
    const paint = canvas.getContext("2d"), image = paint.createImageData(W, H), px = new Uint8Array(W * H), rgb = PALETTE.map(({ hex }) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
    const fit = () => { const n = Math.max(1, Math.floor(Math.min(win.innerWidth / W, (win.innerHeight - (pad.offsetHeight ? pad.offsetHeight + 14 : 0)) / H))); canvas.style.width = `${W * n}px`; canvas.style.height = `${H * n}px`; };
    const before = doc.activeElement; let last = null, due = 0, asked = 0, shown = null;
    // A shortcut still goes to the app, but a direction pressed before the
    // modifier must stop. Alt can also change the letter reported at keyup.
    const directions = new Map();
    const key = (e) => {
      const id = e.code || e.key?.toLowerCase();
      if (e.type === "keyup" && directions.has(id)) {
        machine.hold(directions.get(id), false);
        directions.delete(id);
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      e.stopImmediatePropagation();
      const b = KEYS[e.key] || KEYS[e.key?.toLowerCase()];
      if (b || e.key === "Tab") e.preventDefault();
      if (!b || e.type !== "keydown" || e.repeat) return;
      if (WAY[b]) directions.set(id, b);
      press(b, true);
    };
    const letGo = () => { directions.clear(); for (const b of Object.keys(WAY)) machine.hold(b, false); };
    function frame(now) {
      due = Math.min(6, due + (last === null ? 1 : (now - last) * 0.06)); last = now; while (due >= 1) { machine.tick(); due -= 1; }
      machine.draw(px); for (let i = 0; i < px.length; i++) { const c = rgb[px[i]]; image.data[i * 4] = c[0]; image.data[i * 4 + 1] = c[1]; image.data[i * 4 + 2] = c[2]; image.data[i * 4 + 3] = 255; } paint.putImageData(image, 0, 0);
      const words = machine.words(); if (words !== shown) said.textContent = shown = words;
      for (const e of machine.take()) { onEvent(e); if (e.type === "quit") return close(); }
      asked = win.requestAnimationFrame(frame);
    }
    function close() { if (!box.isConnected) return; win.cancelAnimationFrame(asked); win.removeEventListener("keydown", key, true); win.removeEventListener("keyup", key, true); win.removeEventListener("blur", letGo); win.removeEventListener("resize", fit); box.remove(); before?.focus?.(); onClose(); }
    win.addEventListener("keydown", key, true); win.addEventListener("keyup", key, true); win.addEventListener("blur", letGo); win.addEventListener("resize", fit);
    host.append(box); fit(); box.focus(); asked = win.requestAnimationFrame(frame);
    return { machine, close };
  }

  return { W, H, LIMIT, PALETTE, FONT, wrap, check, open, mount };
});
