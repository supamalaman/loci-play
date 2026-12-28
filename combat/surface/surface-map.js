"use strict";
// Forum's small map (R-20261223-37): where everyone stands, in the stage's top corner, and the same map grown so the player can pick
// an exact tile. One part for both uses: a caller gives it the tiles that can be picked and what each says, and it draws and names them.
// Moving is its first caller; aiming a technique at the ground is the other (FS4). It reads the engine's answers and changes nothing.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./surface.js"), () => require("../stealth/stealth.js"));
  else root.ConceptCombatSurfaceMap = factory(root.ConceptCombatSurface, () => root.ConceptCombatStealth);
})(typeof self !== "undefined" ? self : this, function (SF, stealth) {
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const keyOf = (at) => at.join(",");
  const GROUND = { wall: "blocked", deep: "deep water", water: "shallow water", hurt: "this ground hurts", slow: "slow ground", open: "open ground" };
  // What the ground is, in the map's few words. An object is never named: a decoy or a trap must not give itself away here.
  function groundKind(t) {
    const wet = (t.tags || []).includes("water");
    if (t.blocksMove) return wet ? "deep" : "wall";
    if (t.hazard > 0) return "hurt";
    return wet ? "water" : (t.moveCost || 1) > 1 ? "slow" : "open";
  }
  const standing = (u) => !!u && !u.defeated && !u.notArrived;   // someone running away is still on the ground, and can still be hit
  // Can the player's side see them? Someone on it needs a clear line, and a fighter who hides or plays dead is seen by nobody.
  function seen(E, s, id, u) {
    const side = s.actors[id].side;
    if (u.side === side) return true;
    if (stealth()?.concealed(u) || u.status?.playingDead) return false;
    return Object.values(s.actors).some((v) => standing(v) && v.side === side && E.geometry.hasSight(s, v.x, v.y, u.x, u.y));
  }
  // The map as data: the ground, everyone the player's side can see, and how many foes it can't. One playing dead is left out of the count, which would give them away.
  function mapView(E, s, id) {
    const rows = s.arena.map.length, cols = s.arena.map[0].length, tiles = [], units = []; let unseen = 0;
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) tiles.push({ x, y, kind: groundKind(E.geometry.tileAt(s, x, y)) });
    for (const u of Object.values(s.actors)) {
      if (!standing(u)) continue;
      const who = u.id === id ? "me" : u.side === s.actors[id].side ? "ally" : u.side === "bystander" ? "other" : "foe";
      if (!seen(E, s, id, u)) { if (who === "foe" && !u.status?.playingDead) unseen++; continue; }
      units.push({ id: u.id, name: u.name, who, x: u.x, y: u.y, w: u.size?.w || 1, h: u.size?.h || 1 });
    }
    return { cols, rows, tiles, units, unseen };
  }
  // The tiles this fighter can walk to now, at the engine's own cost. Each has passed the engine's preview, so none is refused when picked.
  function moveChoices(E, s, id) {
    const out = [];
    for (const o of E.moveOptions(s, id)) {
      const action = { type: "move", actor: id, to: o.to }; let ok = false;
      try { ok = E.preview(s, action).ok; } catch (_) { ok = false; }
      if (ok) out.push({ at: o.to, apCost: o.tempoCost, action });
    }
    return out;
  }
  // Who could be reached from that tile with the AP left. It asks as if he already stood there, without playing the walk, so a trap on the
  // way stays a secret, and it names foes already in sight and nobody else.
  function inRangeFrom(E, s, id, choice) {
    const me = s.actors[id], there = { ...s, actors: { ...s.actors, [id]: { ...me, x: choice.at[0], y: choice.at[1], tempo: me.tempo - choice.apCost } } }, by = new Map();
    for (const a of SF.abilitiesFor(E, there, id, { ground: false })) for (const t of a.targets) {
      const u = s.actors[t.unitId]; if (!u || u.side === me.side || u.side === "bystander" || !seen(E, s, id, u)) continue;
      if (!by.has(u.id)) by.set(u.id, { name: u.name, abilities: [] }); by.get(u.id).abilities.push(a.name);
    }
    return [...by.values()];
  }

  // The small one: ground and markers in one picture, whatever the arena's size. Shapes differ as well as colours.
  function smallHtml(view) {
    const mark = (u) => { const cx = u.x + u.w / 2, cy = u.y + u.h / 2, r = Math.min(u.w, u.h) * .42;
      return u.who === "foe" ? `<path class="is-foe" data-mark="${esc(u.id)}" d="M${cx} ${cy - r * 1.25}L${cx + r * 1.25} ${cy}L${cx} ${cy + r * 1.25}L${cx - r * 1.25} ${cy}Z"/>` : `<circle class="is-${u.who}" data-mark="${esc(u.id)}" cx="${cx}" cy="${cy}" r="${r}"/>`; };
    return `<svg viewBox="0 0 ${view.cols} ${view.rows}" aria-hidden="true">${view.tiles.map((t) => `<rect class="is-${t.kind}" x="${t.x}" y="${t.y}" width="1" height="1"/>`).join("")}${view.units.map(mark).join("")}</svg>`;
  }
  // The large one. choices: [{ at, apCost }], with no apCost when every tile costs the same (aiming); covers: the tiles the picked one would touch; pick: "x,y" or null; cursor: the tile the keys are on; sprite(unit) -> html.
  function bigHtml(view, { choices = [], pick = null, cursor = null, covers = [], sprite = () => "" } = {}) {
    const can = new Map(choices.map((c) => [keyOf(c.at), c])), touched = new Set(covers.map(keyOf)), who = new Map(view.units.map((u) => [`${u.x},${u.y}`, u]));
    const cover = (x, y) => view.units.find((u) => x >= u.x && x < u.x + u.w && y >= u.y && y < u.y + u.h);
    return `<div class="cc-surface-tiles" role="group" aria-label="The ground, ${view.cols} by ${view.rows}" style="--cols:${view.cols};--rows:${view.rows}">${view.tiles.map((t) => {
      const k = keyOf([t.x, t.y]), c = can.get(k), on = cover(t.x, t.y), here = who.get(k);
      const words = [`Column ${t.x + 1}, row ${t.y + 1}`, on ? (on.who === "me" ? "you" : on.name) : GROUND[t.kind], c ? (c.apCost == null ? "you can aim here" : `${c.apCost} AP`) : on ? "" : "out of reach"].filter(Boolean).join(", ");
      return `<button type="button" class="cc-surface-tile is-${t.kind}${c ? " is-can" : ""}${k === pick ? " is-pick" : ""}${touched.has(k) ? " is-touched" : ""}" data-map-at="${k}" aria-label="${esc(words)}"${c ? ` aria-pressed="${k === pick}"` : ' aria-disabled="true"'} tabindex="${k === cursor ? 0 : -1}">`
        + `${here ? `<span class="cc-surface-tile-unit is-${here.who}" data-map-unit="${esc(here.id)}" style="--w:${here.w};--h:${here.h}">${sprite(here)}</span>` : c && c.apCost != null ? `<small>${c.apCost}</small>` : ""}</button>`;
    }).join("")}</div>`;
  }
  // The small map's spoken name: the nearest foe on it, so it tells a listener what the picture shows and no more.
  function mapLabel(E, s, view, myTurn) {
    const me = view.units.find((u) => u.who === "me"), far = (u) => E.geometry.dist(s, me.x, me.y, u.x, u.y), foe = me && view.units.filter((u) => u.who === "foe").sort((a, b) => far(a) - far(b))[0];
    return `Map. ${foe ? `${foe.name}: ${far(foe)} ${far(foe) === 1 ? "tile" : "tiles"} away. ` : ""}${myTurn ? "Open it to pick where to stand." : "Open it to look."}`;
  }
  const listed = (a) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a.at(-1)}`);
  // What the player reads under the large map.
  function mapWords(view, { choices, choice, foes = [], myTurn, tempo }) {
    const out = [];
    if (choice) out.push(`${choice.apCost} AP, and ${tempo - choice.apCost} left.`, foes.length ? `In range from there: ${foes.map((f) => `${f.name} (${listed(f.abilities)})`).join("; ")}.` : "No foe in range from there.");
    else out.push(!myTurn ? "You can look now, and move on your turn." : choices.length ? "Pick a lit tile. The number is its AP." : "You can't walk anywhere right now.");
    if (view.unseen) out.push(view.unseen === 1 ? "One foe is out of sight." : `${view.unseen} foes are out of sight.`);
    return out.join(" ");
  }
  // The same line while aiming a technique: what to do, then who the player can see standing where it would land.
  function aimWords(view, { choices, choice }) {
    if (!choice) return choices.length ? "Pick a lit tile." : "There is nowhere to aim it right now.";
    const hit = new Set(choice.tiles.map(keyOf)), on = view.units.filter((u) => { for (let y = u.y; y < u.y + u.h; y++) for (let x = u.x; x < u.x + u.w; x++) if (hit.has(keyOf([x, y]))) return true; return false; });
    const n = choice.tiles.length;
    return `It lands on ${n === 1 ? "this tile" : `${n} tiles`}. ${on.length ? `Standing there: ${listed(on.map((u) => (u.who === "me" ? "you" : u.name)))}.` : "You see nobody there."}`;
  }
  // The next tile for an arrow key, kept on the map.
  const STEP = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  function stepFrom(view, at, key) {
    const d = STEP[key]; if (!d) return null; const [x, y] = at.split(",").map(Number);
    return keyOf([Math.max(0, Math.min(view.cols - 1, x + d[0])), Math.max(0, Math.min(view.rows - 1, y + d[1]))]);
  }
  return { mapView, moveChoices, inRangeFrom, smallHtml, bigHtml, mapLabel, mapWords, aimWords, stepFrom, keyOf };
});
