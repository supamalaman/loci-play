"use strict";
// Duck Goliath (claude-heiress-and-goliath-rivals-spec HG2): Threshold + Constraint. Four stones that light when he gains ground on a foe.
// Runes are a plain number on the fighter ({ lit, start, gained }), so a save keeps them.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatDuckGoliath = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const THR = "threshold", CON = "constraint", PAIR = [THR, CON];
  const R = { cap: 4, begin: 2, clinched: 1, per: 2, perTurn: 2, shoved: 2, crowded: 1, crowd: 2, run: 3, fist: 10, fistPer: 3, guard: 8, guardAp: 10, ult: 10, ultPer: 4, ultShove: 2, aiRun: 5, aiGuard: 21, aiHurt: 0.75, aiLate: 60, aiDark: 5, aiClinch: 14, aiClinchAt: 2 };
  const WORD = ["No", "One", "Two", "Three", "Four"];
  const is = (a) => !!a && a.primary === THR && a.secondary === CON;   // the stones answer the pair, never a name
  const lit = (a) => is(a) ? a.runes?.lit ?? R.begin : 0;   // he walks in with some lit, before anything has been counted
  const runes = (n) => `${n === 1 ? "a rune" : `${WORD[n].toLowerCase()} runes`}`;

  const def = (name, concepts, tier, more) => ({
    name, concepts, tier, range: 1, cost: 4, potency: 0, channel: "nigredo", damageType: "nigredo", delivery: "contact", target: "enemy", area: { shape: "single" },
    effect: "damage", classKind: "duck_goliath", effectCategory: "conditional", actionCost: tier === "ultimate" ? 50 : 25,
    timing: "immediate", expiry: "Instant.", dependencies: ["classes/duck-goliath.js"], pairOnly: true, pairs: [PAIR], prerequisites: "Threshold + Constraint equipped.", ...more, phiForceCost: more.cost ?? 4 });
  const abilities = {
    cutOffTheRing: def("Cut Off the Ring", [CON], "refined", { cost: 5, actionCost: 35, range: R.run, target: "tile", delivery: "self", effect: "classEffect",
      reveal: `Run a straight line of up to ${R.run} tiles and stop beside the first foe on it. No damage.`, mechanism: "He takes the ground a foe wanted to back into. If he can feel his stones, ground gained lights them.",
      potencyDefinition: "No damage.", targetRule: `A tile up to ${R.run} away in a straight line. Walls, objects, fighters and steep steps end the run.`, price: "5 ΦF, 35 AP.",
      counter: "Hold him, or leave something in his line.", teaches: "The ring gets smaller for whoever backs up.", newEffect: "a run that stops beside a foe" }),
    litFist: def("Lit Fist", [THR], "basic", { cost: 3, potency: R.fist,
      reveal: `${R.fist} impact, +${R.fistPer} for each lit rune. The runes stay lit.`, mechanism: "A bare fist with lit stones behind it.",
      potencyDefinition: `${R.fist} impact, +${R.fistPer} for each lit rune.`, targetRule: "One foe beside you.", price: "3 ΦF, 25 AP.", counter: "Throw him or shove him 2 tiles first, or break his clinch.",
      teaches: "Distance covered is force stored.", newEffect: "potency from lit runes" }),
    runeGuard: def("Rune Guard", [THR], "refined", { cost: 4, actionCost: R.guardAp, tempoCost: R.guardAp, range: 0, target: "self", delivery: "self", effect: "barrier", protection: R.guard, duration: 1, wardLabel: "Rune Guard", classNeeds: "litRune",
      expiry: "Until your next turn, or until it is used up.", reveal: `Puts out 1 rune for a ward of ${R.guard} until your next turn.`, mechanism: "One stone goes dark and its light covers him.",
      potencyDefinition: `A ward of ${R.guard}.`, targetRule: "Yourself. Needs a lit rune.", price: `4 ΦF, ${R.guardAp} AP and 1 lit rune.`, counter: "A technique marked to pass through wards, or wait a turn.",
      teaches: "What you stored to hit with can also keep you standing.", newEffect: "a ward paid for with a rune" }),
    lastRune: def("Last Rune", PAIR, "ultimate", { cost: 16, potency: R.ult, knockback: R.ultShove, merge: true, timing: "announced", announce: "All four stones flare.",
      reveal: `${R.ult} impact, +${R.ultPer} for each lit rune, and a ${R.ultShove}-tile shove. Puts out every rune.`, mechanism: "Merge: Constraint kept you in reach, and Threshold lets it all go at once.",
      potencyDefinition: `${R.ult} impact, +${R.ultPer} for each lit rune.`, targetRule: "One foe beside you.", price: "16 ΦF, 50 AP and a full bar; announce it and accept the response window.",
      counter: "Guard or dodge the announcement.", teaches: "A full measure is spent in one motion.", newEffect: "spends every lit rune" }),
  };

  // A foe he can see: the live hostility checks (H.foe is class-runtime's), in his Dream, in sight.
  const foes = (s, a, H) => Object.values(s.actors).filter((u) => H.foe(s, a, u) && (!H.dreamSame || H.dreamSame(s, a.x, a.y, u.x, u.y)));
  const nearest = (s, a, H, at = [a.x, a.y]) => { let best = null;
    for (const u of foes(s, a, H)) { const d = H.dist(s, at[0], at[1], u.x, u.y); if ((best == null || d < best) && H.hasSight(s, at[0], at[1], u.x, u.y)) best = d; }
    return best; };
  const open = (s, a, H, at) => { a.runes = { lit: lit(a), start: nearest(s, a, H, at), gained: 0 }; };
  // How many runes standing at `at` would light now: every 2 tiles nearer than at the start of his turn, 2 a turn at most.
  function wouldLight(s, a, H, at = [a.x, a.y]) {
    const r = a.runes; if (!is(a) || r?.start == null) return 0;
    const now = nearest(s, a, H, at); if (now == null) return 0;
    return Math.max(0, Math.min(R.perTurn, Math.floor((r.start - now) / R.per)) - r.gained);
  }
  function gainGround(s, a, from, H) {
    if (!is(a) || a.defeated || s.preview) return;
    if (!a.runes) open(s, a, H, from);   // his first move of the battle: his turn may have started before anything was counted
    const n = wouldLight(s, a, H); if (!n) return;
    a.runes.gained += n;
    const had = a.runes.lit; a.runes.lit = Math.min(R.cap, had + n); const up = a.runes.lit - had;
    if (up) H.log(s, { kind: "effect", actor: a.id, runes: a.runes.lit, text: `${WORD[up]} rune${up === 1 ? " lights" : "s light"}: ${a.runes.lit} of ${R.cap}.`, why: [`He ended ${r2(a, s, H)} nearer than he began his turn.`] });
  }
  const r2 = (a, s, H) => { const d = a.runes.start - nearest(s, a, H); return `${d} tile${d === 1 ? "" : "s"}`; };
  function dim(s, a, n, why, H) {
    const out = Math.min(n, lit(a)); if (!out) return;
    a.runes ||= { lit: lit(a), start: null, gained: 0 };
    a.runes.lit -= out;
    H.log(s, { kind: "effect", actor: a.id, runes: a.runes.lit, text: `${why}: ${runes(out)} go${out === 1 ? "es" : ""} out.` });
  }
  function turnStart(s, a, H) {
    if (!is(a) || a.defeated || s.preview) return;
    if (foes(s, a, H).filter((u) => H.dist(s, a.x, a.y, u.x, u.y) <= 1).length >= R.crowd) dim(s, a, R.crowded, "Crowded", H);
    open(s, a, H);
    const held = foes(s, a, H).find((u) => holds(a, u)), had = lit(a);   // a clinch feeds the stones: there is no ground left to gain on someone he is holding
    if (held && had < R.cap) { a.runes.lit = Math.min(R.cap, had + R.clinched); H.log(s, { kind: "effect", actor: a.id, runes: a.runes.lit, text: `He has hold of ${held.name}. One rune lights: ${a.runes.lit} of ${R.cap}.` }); }
  }
  const holds = (a, u) => (u.status?.held?.by === a.id && (u.status.held.until == null || u.status.held.until >= u.ownerTurns)) || u.status?.grappled?.owner === a.id;
  // Called where a body has really moved by force. A current or an ally is no foe.
  function forcedMove(s, mover, unit, H, hazard) {
    if (!lit(unit) || hazard || !mover || mover.side === unit.side) return;
    if (s.preview) { unit.runes = { start: null, gained: 0, ...unit.runes, lit: lit(unit) - Math.min(R.shoved, lit(unit)) }; return; }   // a look ahead shows them dark, and says nothing
    dim(s, unit, R.shoved, "Shoved off his line", H);
  }

  function price(s, a, id, m) {   // before anyone compares it, so the computer and the card see the real blow
    if (id === "litFist") m.potency += R.fistPer * lit(a);
    if (id === "lastRune") m.potency += R.ultPer * lit(a);
  }
  function beforeAbility(s, a, m) {
    const id = m.id || m.ability;
    if (id === "runeGuard" && !lit(a)) return "Rune Guard needs a lit rune.";
    if (id === "lastRune" && !is(a)) return "Equip Threshold and Constraint for Last Rune.";
    return null;
  }
  // Paid at the cast, like every other price: a Last Rune that misses has still gone dark.
  function commit(s, a, m, H) {
    if (s.preview || !lit(a)) return;
    if (m.id === "runeGuard") dim(s, a, 1, "Rune Guard", H);
    if (m.id === "lastRune") dim(s, a, R.cap, "Last Rune", H);
  }
  // The run: tile by tile to the aimed distance, ending before whatever stands in the way, a foe included.
  function run(s, a, tx, ty, H) {
    const dx = Math.sign(tx - a.x), dy = Math.sign(ty - a.y), n = Math.max(Math.abs(tx - a.x), Math.abs(ty - a.y));
    if ((dx && dy) || !n || n > R.run) return null;
    const path = []; let [x, y] = [a.x, a.y];
    for (let i = 0; i < n; i++) {
      const nx = x + dx, ny = y + dy;
      if (!H.free(s, nx, ny, H) || (s.arena.objects || []).some((o) => o.x === nx && o.y === ny) || Math.abs(H.heightAt(s, nx, ny) - H.heightAt(s, x, y)) > 1 || !H.dreamSame(s, x, y, nx, ny)) break;
      path.push([nx, ny]); [x, y] = [nx, ny];
    }
    return path;
  }
  function target(s, a, m, tx, ty, H) {
    if ((m.ability || m.id) !== "cutOffTheRing") return null;
    const no = (error) => ({ ok: false, error });
    const path = tx == null ? null : run(s, a, tx, ty, H);
    if (!path) return no(`Cut Off the Ring runs a straight line of up to ${R.run} tiles.`);
    if (!path.length) return no("There is no open ground that way.");
    const end = path.at(-1); if (end[0] !== tx || end[1] !== ty) return no(`The run would stop at (${end[0]},${end[1]}): aim there.`);
    return { ok: true, tiles: path, targets: [] };
  }
  function resolve(s, a, inst, H) {
    if ((inst.ability || inst.id) !== "cutOffTheRing") return false;
    const aim = inst.aim || inst.tiles?.at(-1), path = aim && !H.bodyHold(s, a) ? run(s, a, aim[0], aim[1], H) : null;
    if (!path?.length) { H.log(s, { kind: "miss", actor: a.id, text: `${a.name} has no open ground to run.` }); return true; }
    const from = [a.x, a.y], walked = [];
    for (const [x, y] of path) { const was = [a.x, a.y]; a.x = x; a.y = y; walked.push([x, y]); H.applyEntryEffects(s, a, a, x, y, "runs through", was); if (a.defeated || a.x !== x || a.y !== y) break; }
    H.log(s, { kind: "move", actor: a.id, path: [from, ...walked], cost: 0, text: `${a.name} cuts off the ring: he runs to (${a.x},${a.y}).` });
    gainGround(s, a, from, H);
    return true;
  }
  function aiValue(s, a, cand, H) {
    if (cand.ability === "cutOffTheRing") { const at = cand.target; if (!at) return 0;
      return wouldLight(s, a, H, at) > 0 && foes(s, a, H).some((u) => H.dist(s, at[0], at[1], u.x, u.y) <= 1) ? R.aiRun : 0; }
    if (cand.ability === "runeGuard") return lit(a) && !(a.status?.ward?.protection > 0) && a.lf < a.maxLF * R.aiHurt && a.tempo < R.aiLate && foes(s, a, H).some((u) => H.dist(s, a.x, a.y, u.x, u.y) <= 1) ? R.aiGuard : 0;
    return null;
  }
  // HG2b: what putting out his stones is worth to a foe: the fighter before an act, and as the look ahead leaves him.
  const darkened = (was, now) => Math.max(0, lit(was) - lit(now)) * R.aiDark;
  const thrownDark = (f) => Math.min(R.shoved, lit(f)) * R.aiDark;
  const clinchBonus = (a, id) => id === "clinch" && lit(a) >= R.aiClinchAt ? R.aiClinch : 0;
  const count = (a) => is(a) ? { lit: lit(a), cap: R.cap } : null;   // the card and the board mark
  return { abilities, RULES: R, is, lit, wouldLight, moved: gainGround, turnStart, forcedMove, price, beforeAbility, commit, target, resolve, aiValue, darkened, thrownDark, clinchBonus, count };
});
