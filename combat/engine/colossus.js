"use strict";
// The Somatic Colossus (claude-somatic-colossus-spec C0 to C2; R-20261223-24, -26, -30, -35): a huge body grown around a fighter and worn, 2 by 2,
// until two of its four parts are maimed, or they let it go, fall, or run out of room for it. No clock. It is still them: the same LF, ΦF, AP, concepts and one turn a round. Their own wounds are set
// aside while it is worn, and the form's go with it. While it is worn one wound a round lands, from anything (injury.js wound). Numbers: content.js rules.colossus.
// Who may grow it: a.lentForm (a scenario's lendForm, that battle only). The Lab's graft is ACQ1's.
//   refusal(s, a)          → why it can't be grown now, or null; asked by the action and the menu
//   grow(s, a) / letGo(s, a) → the two actions (engine/actions-forms.js)
//   end(s, a, text)        → the fighter's own body, wounds and size come back, on the form's top-left tile
//   settle(s)              → apply() runs it last: the form goes when a fallen fighter gets up, it breaks at its second maimed part (after the
//                            blow, so the rest of that blow never reaches the fighter), and it never ends an action on top of anyone
//   aims(s, a, f)          → the aimed Strikes a computer fighter is offered at a worn form: arms and legs only (the head is a Headhunter's, R-20261217-29)
//   aimValue(s, a, cand, plain, pv) → what one is worth, from the same Strike not aimed; null for any other Strike
//   entered(s, a, x, y, from) → the tiles its body has just come onto, the worst hazard first
// A part of the Concept Combat engine: engine.js installs it with the host object H.
(function (root, install) {
  if (typeof module === "object" && module.exports) module.exports = install;
  else (root.ConceptCombatEngineParts = root.ConceptCombatEngineParts || {}).colossus = install;
})(typeof self !== "undefined" ? self : this, function install(H) {
  const ID = "colossus", R = (s) => s.rules.colossus, SIZE = { w: 2, h: 2 };
  const worn = (a) => a?.form?.worn === ID;
  const fits = (s, a, x, y) => {
    const u = { ...a, size: SIZE, form: { worn: ID } }, was = [a.x, a.y]; [a.x, a.y] = [-9, -9];   // out of its own way: on a tile two bodies share, the lookup would answer with this one
    try { const wall = H.barrierAt(s, x, y); return H.inside(s, x, y) && !H.tileAt(s, x, y).blocksMove && !(wall && !wall.passable) && !H.unitAt(s, x, y) && H.footOpen(s, u, x, y, "move"); } finally { [a.x, a.y] = was; }
  };
  function refusal(s, a) {
    const r = R(s); if (!r || a.lentForm !== ID) return "You have no body like that to grow.";
    if (worn(a)) return "You are already wearing it.";
    if (a.form) return "Let your current form end first.";
    if (a.grown) return "Once a battle: you have already grown it.";
    if (a.lf < r.minLf) return `Growing needs at least ${r.minLf} Life Force.`;
    if ((a.ultimateCharge || 0) < r.bar) return `Needs ${r.bar} of the ultimate bar (${a.ultimateCharge || 0} now).`;
    if (a.pf < r.pf) return `Needs ${r.pf} ΦF.`;
    if (a.tempo < r.ap) return `Needs ${r.ap} action points.`;
    if (!fits(s, a, a.x, a.y)) return "No room: it also needs the tile to your right, the one below you, and the one between them.";
    return null;
  }
  function grow(s, a) {
    const no = refusal(s, a); if (no) return no;
    const r = R(s), spend = H.spendTempo(s, a, r.ap, "Grow the Colossus"); if (spend) return spend;
    a.pf -= r.pf; a.ultimateCharge -= r.bar;
    if (a.status.ward?.flow) a.status.ward = null; a.flowOn = false;   // the bar is spent, so the flow state goes with it, as with an ultimate
    a.form = { name: r.name, worn: ID, since: s.round, strike: { range: r.reach, potency: s.rules.strike.potency + r.strikeAdd },
      own: { injuries: H.Injury.fresh(a.injuries), aimedWound: a.aimedWound || null, size: a.size || null, sprite: a.sprite ?? null } };
    a.injuries = H.Injury.fresh(); delete a.aimedWound;
    a.size = { ...SIZE }; a.sprite = r.sprite; a.grown = true;
    H.log(s, { kind: "transform", actor: a.id, form: r.name, tiles: H.footprint(a), text: `${a.name} grows: roots, ribs and leaves close around them. ${r.name}, two tiles by two.`,
      why: [`${r.ap} action points, ${r.pf} ΦF and ${r.bar} of the ultimate bar. No Life Force is healed.`, "It has no clock: it lasts until two of its four parts are maimed, or they let it go, fall, or run out of room for it. Their own wounds wait underneath, and come back with them."] });
    return null;
  }
  function end(s, a, text) {
    const { own, name } = a.form;
    a.injuries = H.Injury.fresh(own.injuries); delete a.aimedWound; if (own.aimedWound) a.aimedWound = own.aimedWound;
    if (own.size) a.size = own.size; else delete a.size;
    if (own.sprite == null) delete a.sprite; else a.sprite = own.sprite;
    a.form = null;
    H.log(s, { kind: "transformEnd", actor: a.id, form: name, tiles: [[a.x, a.y]], text, why: ["The form's wounds go with it. Their own are as they were."] });
  }
  function letGo(s, a) {
    end(s, a, `${a.name} lets the ${R(s).name} go, and steps out where its corner stood.`);
    return null;
  }
  function settle(s) {
    for (const a of Object.values(s.actors)) {
      if (!worn(a)) continue;
      if (a.defeated) { if (!a.pocketed) a.form.fell = true; continue; }   // held in Cosmos's marble is out of play, not fallen (engine/invasion.js)
      if (a.form.fell) { end(s, a, `${a.name} gets up without the ${R(s).name}.`); continue; }
      if (H.Injury.maimedCount(a) >= R(s).breakAt) {
        const debt = R(s).breakDebt; a.tempoDebt = (a.tempoDebt || 0) + debt;
        end(s, a, `The ${R(s).name} breaks: two parts maimed. ${debt} AP off ${a.name}'s next turn.`); continue;
      }
      if (fits(s, a, a.x, a.y)) continue;
      let to = null;
      for (let y = 0; y < s.arena.h; y++) for (let x = 0; x < s.arena.w; x++) { const d = (x - a.x) ** 2 + (y - a.y) ** 2; if ((!to || d < to[2]) && fits(s, a, x, y)) to = [x, y, d]; }
      if (!to) { end(s, a, `There is no room left for the ${R(s).name}: ${a.name} steps out of it.`); continue; }
      const from = [a.x, a.y]; [a.x, a.y] = to;
      H.log(s, { kind: "move", actor: a.id, forced: true, path: [from, [a.x, a.y]], text: `The ${R(s).name} shifts its weight to (${a.x},${a.y}): there was no room for all of it.` });
    }
  }
  const stepsLeft = (s, a, n) => worn(a) ? Math.max(0, Math.min(n, R(s).moves - (a.walkedThisTurn || 0))) : n;
  function entered(s, a, x, y, from) {
    const was = from ? H.footprint({ ...a, x: from[0], y: from[1] }) : [], tiles = H.footprint({ ...a, x, y }).filter(([p, q]) => !was.some(([u, v]) => u === p && v === q));
    const foe = (e) => s.actors[e.owner]?.ownerTurns < e.expiresAt && s.actors[e.owner]?.side !== a.side;
    const hurt = ([p, q]) => (H.tileAt(s, p, q).hazard || 0) + (s.terrainEffects || []).filter((e) => e.kind === "thorn" && foe(e) && e.tiles?.some(([u, v]) => u === p && v === q)).reduce((n, e) => n + (e.dmg || 0), 0);
    return (tiles.length ? tiles : [[x, y]]).map((t) => [t, hurt(t)]).sort((m, n) => n[1] - m[1]).map(([t]) => t);
  }
  // Nothing is offered inside a preview: a preview lands no wound, so a second aimed Strike would look open when it is not.
  function aims(s, a, f) {
    if (s.preview || !worn(f) || f.defeated || f.status?.stance?.line || H.Injury.aimHeld(s, f)) return [];   // in a sword stance the open-line Strikes already aim
    const C = s.rules.actionCosts, reach = H.strikeRange(s, a), at = H.nearTile(f, ...H.nearTile(a, f.x, f.y)), effort = Math.floor((Math.min(C.strike, C.strikeMax, a.tempo - s.rules.injury.aimAp)) / 5) * 5;
    if (effort < C.strikeMin || H.dist(s, ...H.nearTile(a, ...at), ...at) > reach) return [];
    return ["arms", "legs"].filter((z) => H.Injury.gradeOf(f, z) < 2).map((aim) => ({ type: "strike", actor: a.id, target: at, aim, effort }));
  }
  // The miss is priced by its odds. The preview rolls the real one, so scoring from an aimed preview would let the computer see it coming.
  // A parry nobody has seen is priced as if it weren't there, as ai.js does for the blow itself.
  function aimValue(s, a, cand, plain, preview) {
    const f = cand.type === "strike" && ["arms", "legs"].includes(cand.aim) && H.actorAt(s, ...cand.target);
    if (!f || !worn(f) || f.status?.stance?.line) return null;
    const { aim, ...same } = cand, base = plain(same); if (base < 0) return base;
    const pv = preview(same), hidden = f.status?.parry && !s.disclosures?.[f.id]?.rebound, lands = pv.ok && (hidden || pv.events.some((e) => e.kind === "damage" && e.target === f.id && e.actor === a.id)), W = R(s).aim, g = H.Injury.gradeOf(f, aim);
    const worth = !lands || pv.state.actors[f.id].defeated ? 0 : g === 0 ? W.whole : H.Injury.maimedCount(f) + 1 >= R(s).breakAt ? W.last : W.wounded;
    return (base + worth) * (1 - s.rules.injury.aimMiss);
  }
  return { Colossus: { worn, refusal, grow, end, letGo, settle, stepsLeft, entered, aims, aimValue } };
});
