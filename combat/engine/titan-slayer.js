"use strict";
// The Titan-Slayer Mech (claude-titan-slayer-mech-spec TM1; R-20261223-25, -27, -35): one foe, 2 by 2, with a gun and no techniques, that shoots at a worn
// Colossus's arms and legs. It braces to reload, which is when to hit it. A killing blow doesn't beat it: it becomes its pilot, the same fighter in the battle.
// Numbers: content.js rules.titanSlayer.
//   is(u)                    → u is the machine (never its pilot)
//   origin(a, x, y)          → the tile its shot is measured from: the nearest of its four; anyone else's own tile
//   decide(s, a, h)          → its whole turn, one action at a time: reload, walk up, aim at a limb, one plain shot, end (engine/ai.js)
//   aimAp, spent, openLimb, landLimb, answer, bitten → that shot's price, its once a turn, the pause to react (engine/window.js), how it lands after it, how the computer reacts, whether a Guard softened it
//   wounds, shock, slowed   → its aimed shot at a worn Colossus: how many wounds it makes (injury.js wound), the slow it leaves, and that slow taken from the next turn (turns.js)
//   braced(s, a)             → after its reload: exposed until its next turn, and the turn is over (actions-strike.js reloadGun)
//   turnEnd(s, a)            → says when the next turn's shots are its last
//   survivor, falling(u)     → the survival rule (survive.js) and its hold: the machine stays up at 1 LF until the blow is over
//   settle(s)                → apply() runs it last: a machine that fell is its pilot now, so nothing left in that blow reaches them
//                              (in a preview it is only a beaten machine at 0 LF)
// A part of the Concept Combat engine: engine.js installs it with the host object H.
(function (root, install) {
  if (typeof module === "object" && module.exports) module.exports = install;
  else (root.ConceptCombatEngineParts = root.ConceptCombatEngineParts || {}).titanSlayer = install;
})(typeof self !== "undefined" ? self : this, function install(H) {
  const MECH = "titan_mech", PILOT = "titan_pilot", LIMBS = ["arms", "legs"], R = (s) => s.rules.titanSlayer;
  const is = (u) => u?.character === MECH;
  const origin = (a, x, y) => (is(a) ? H.nearTile(a, x, y) : [a.x, a.y]);
  const giant = (u) => !!H.Colossus?.worn(u);
  // The nearest tile of a wide target, as seen from the machine's nearest tile.
  const tileOf = (a, t) => H.nearTile(t, ...H.nearTile(a, t.x, t.y));
  const gap = (s, a, t) => { const at = tileOf(a, t); return H.dist(s, ...origin(a, ...at), ...at); };
  const clear = (s, a, t) => { const at = tileOf(a, t); return gap(s, a, t) <= H.gunRange(s, a) && H.hasSight(s, ...origin(a, ...at), ...at); };
  // The more hurt of arms and legs that isn't maimed yet; the arms when they are level. Never the head: that is a Headhunter's (R-20261217-29).
  function limb(s, t) {
    if (!giant(t)) return null;
    const open = LIMBS.filter((z) => H.Injury.gradeOf(t, z) < 2).sort((m, n) => H.Injury.gradeOf(t, n) - H.Injury.gradeOf(t, m));
    return open[0] || null;
  }
  const byNeed = (s, a) => (m, n) => (giant(n) ? 1 : 0) - (giant(m) ? 1 : 0) || gap(s, a, m) - gap(s, a, n) || (m.id < n.id ? -1 : 1);
  function decide(s, a, h) {
    const end = { type: "end", actor: a.id }, C = s.rules.actionCosts, t = (a.titan ||= {}), ok = (act) => h.apply(s, act, { preview: true }).ok;
    if (t.done === a.ownerTurns || a.tempo <= 0) return end;
    if (!(a.gun?.shots > 0)) { const load = { type: "reloadGun", actor: a.id }; return ok(load) ? load : end; }
    const foes = h.foes(s, a).sort(byNeed(s, a)), mark = foes.find((f) => clear(s, a, f));
    if (!mark) {
      const near = foes[0]; if (!near) return end;
      const left = R(s).walk - (a.walkedThisTurn || 0), from = (x, y) => gap(s, { ...a, x, y }, near); if (left <= 0) return end;
      const step = h.moveOptions(s, a.id).filter((o) => H.dist(s, a.x, a.y, ...o.to) <= left && from(...o.to) < from(a.x, a.y))
        .sort((p, q) => from(...p.to) - from(...q.to) || p.tempoCost - q.tempoCost).slice(0, 6).map((o) => ({ type: "move", actor: a.id, to: o.to })).find(ok);
      return step || end;
    }
    const shot = { type: "gunShot", actor: a.id, target: tileOf(a, mark) }, part = limb(s, mark);
    if (part && t.aimed !== a.ownerTurns && !H.Injury.aimHeld(s, mark) && a.tempo >= R(s).shotAp) { const aimed = { ...shot, aim: part }; if (ok(aimed)) return aimed; }
    return ok(shot) ? shot : end;
  }
  function fired(a, aim) { if (is(a)) (a.titan ||= {})[aim ? "aimed" : "done"] = a.ownerTurns; }   // one aimed shot a turn, hit or miss; one plain shot, and its turn is over
  // Its aimed shot is made for the Colossus (Mala, 2026-12-26): it wounds a limb twice over, and slows the body to a share of its next turn's AP.
  // It costs 60 AP and comes once a turn. The game stops for it (Mala: "if you waste your reaction you have to eat it"): a dodge gets clear of it, a Guard leaves an ordinary wound.
  const limbShot = (a, t, zone) => is(a) && giant(t) && LIMBS.includes(zone);
  const guarded = (t) => t.status?.guard?.expiresAt > t.ownerTurns;
  const bites = (src, t, zone, cause) => limbShot(src, t, zone) && cause === "called" && !src.titan?.softened;
  const aimAp = (s, a, t, zone) => (limbShot(a, t, zone) ? R(s).shotAp - s.rules.actionCosts.strike : null);
  const spent = (a) => a.titan?.aimed === a.ownerTurns;
  function openLimb(s, a, t, act) {
    if (!limbShot(a, t, act.aim) || s.preview || s.pending || H.Injury.gradeOf(t, "head") === 2) return false;
    const [tx, ty] = act.target, w = t.size?.w || 1, h = t.size?.h || 1, tiles = [];   // where its corner may not be when the shot lands
    for (let y = ty - h + 1; y <= ty; y++) for (let x = tx - w + 1; x <= tx; x++) if (H.inside(s, x, y)) tiles.push([x, y]);
    const inst = { limb: act.aim, owner: a.id, target: t.id, at: [tx, ty], name: a.gun.item, ability: null, delivery: "line", tiles, title: `It takes aim at your ${act.aim}`,
      ask: "A clean hit ruins that limb and halves the next turn.", guardSays: "one wound, no slow" };
    if (!H.responseOptions(s, t, inst).length) return false;
    s.phase = "response"; s.pending = { inst, attacker: a.id, defenders: [t.id], responded: [], lookedAway: [], announcedTiles: tiles };
    H.log(s, { kind: "incoming", actor: a.id, target: t.id, tiles: H.footprint(t), text: `${a.name} takes aim at ${t.name}'s ${act.aim}.`, why: [`${t.name} may spend the reaction: a dodge to a safe tile gets clear of the shot, and a Guard leaves one ordinary wound and no slow.`] });
    return true;
  }
  function landLimb(s, a, { limb: aim, target, at }) {
    const t = s.actors[target]; if (!t || a.defeated) return;
    const there = !t.defeated && H.footprint(t).some(([x, y]) => x === at[0] && y === at[1]);
    if (there && !H.landShot(s, a, { type: "gunShot", actor: a.id, target: at, aim })) return;   // once the game has stopped for it the shot is fired and paid for, even if something now forbids the hit
    if (H.spendTempo(s, a, R(s).shotAp, a.gun.item, true)) return;
    a.gun.shots -= 1; fired(a, aim); H.log(s, { kind: "act", actor: a.id, target: t.id, fizzled: true, tiles: [at], text: there ? `The shot at ${t.name} goes wide.` : `The shot tears past ${t.name}: they are out of its way.` });
  }
  // How a computer fighter answers it: a Guard for a whole limb; a dodge when a wound would ruin the limb anyway.
  function answer(s, d) {
    const { inst } = s.pending, o = H.responseOptions(s, d, inst), say = (response, more = {}) => ({ type: "respond", actor: d.id, response, ...more });
    const guard = o.some((x) => x.kind === "guard"), dodge = o.filter((x) => x.kind === "reposition" && x.safe).sort((p, q) => p.apCost - q.apCost || H.dist(s, d.x, d.y, ...p.to) - H.dist(s, d.x, d.y, ...q.to))[0];
    if (dodge && (!guard || H.Injury.gradeOf(d, inst.limb) > 0)) return say("reposition", { to: dodge.to });
    return say(guard ? "guard" : "none");
  }
  const bitten = (a, t, aim) => { if (is(a)) (a.titan ||= {}).softened = !!aim && guarded(t); };
  const gunMul = (s, a, t) => (is(a) && giant(t) ? R(s).giantMul : 1);   // every shot it fires at a worn Colossus (Mala, 2026-12-26)
  const wounds = (s, src, t, zone, cause) => (bites(src, t, zone, cause) ? R(s).limbWounds : 1);
  function shock(s, src, t, zone, cause) {
    if (!bites(src, t, zone, cause) || !(R(s).slowTo < 1)) return;
    t.status.titanSlow = { label: "Slowed", owner: src.id, why: "The Limb gun's shot slows the big body: half its action points next turn." };
    H.log(s, { kind: "effect", actor: src.id, target: t.id, text: `The shot locks up the big body: ${t.name} is slowed, with half the action points next turn.`, why: ["Only a Colossus is slowed by it. Guard or dodge the shot, or let the big body go, and there is no slow."] });
  }
  function slowed(s, a) {   // engine/turns.js, once the turn's AP is counted
    if (!a.status?.titanSlow) return; a.status.titanSlow = null; if (!giant(a)) return;
    a.tempo = Math.floor(a.tempo * R(s).slowTo); a.tempoCapacity = Math.max(1, a.tempo);
    H.log(s, { kind: "tempo", actor: a.id, text: `${a.name} is slowed: ${a.tempo} action points this turn.` });
  }
  function braced(s, a) {
    if (!a.gun?.braces) return;
    a.status.exposed = { label: "Braced", owner: a.id, expiresAt: a.ownerTurns + 1, why: "Braced to reload: incoming damage ×1.25 until its next turn." };
    (a.titan ||= {}).done = a.ownerTurns;
    H.log(s, { kind: "effect", actor: a.id, tiles: H.footprint(a), text: "It braces to reload: hits on it do a quarter more damage until its next turn.", why: ["Its turn is over. The next one starts with a full gun."] });
  }
  function turnEnd(s, a) {
    if (!is(a) || a.defeated || a.machineDown || !(a.gun?.shots > 0)) return;
    const next = Object.values(s.actors).some((u) => u.side !== a.side && !u.defeated && !u.notArrived && limb(s, u)) ? 2 : 1;   // an aimed shot and a plain one, or the plain one alone
    if (a.gun.shots <= next) H.log(s, { kind: "note", actor: a.id, text: "One more volley and it has to reload." });
  }
  const survivor = { id: "titanPilot", holds: (s, u) => is(u) && !u.machineDown, then: (s, u) => { u.machineDown = true; } };
  const falling = (u) => { if (!u?.machineDown) return false; u.lf = 1; return true; };
  function settle(s) {
    for (const a of Object.values(s.actors)) {
      if (a.status?.titanSlow && !giant(a)) a.status.titanSlow = null;   // no big body left to slow
      if (!a.machineDown) continue;
      delete a.machineDown; if (a.defeated) continue;
      if (s.preview) { a.lf = 0; continue; }   // a look ahead counts the machine as beaten; shown the pilot's 24 LF, the computer read the last blow as healing and never struck it
      const P = H.C.characters[PILOT], kit = P.configs[0], at = H.footprint(a);
      Object.assign(a, { character: PILOT, name: P.name, sprite: P.sprite, size: null, maxLF: P.maxLF, lf: P.maxLF, traits: P.traits.slice(), primary: kit.primary, secondary: kit.secondary, reserve: (kit.reserve || []).slice(), lens: {},
        injuries: H.Injury.fresh(), tempo: 0, tempoDebt: 0, bankedTempo: 0, reaction: 0, ...H.gunMagazine({}, a.id, null, P) });
      for (const k of Object.keys(a.status)) a.status[k] = null;
      delete a.aimedWound; delete a.titan; delete a.routed; delete a.freeReactionVs; if (a.states) a.states = {};
      H.log(s, { kind: "transform", actor: a.id, form: P.name, tiles: at, text: "The machine is down. The pilot climbs out.", why: [`The same fighter, with ${P.maxLF} Life Force and a pistol. They can't act until their next turn, and they can be talked to.`] });
    }
  }
  return { TitanSlayer: { is, origin, gap, clear, limb, decide, fired, aimAp, spent, openLimb, landLimb, answer, bitten, gunMul, wounds, shock, slowed, braced, turnEnd, survivor, falling, settle } };
});
