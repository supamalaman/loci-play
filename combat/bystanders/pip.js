"use strict";
// Pip, the Cartoon Cataclysm's ward (muse-cartoon-cataclysm-spec#CC1): a
// sightseer who walks his own route beside the Tourist, studies four
// different subjects, and is carried home alive when a blow drops him to 0.
(function(root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatPip = factory();
})(typeof self !== "undefined" ? self : this, function() {
const R = { sight: 12, studyRange: 4, studyCostAp: 25, studiesToFruitful: 4, foeTooClose: 2 };
const is = (a) => !!a && a.character === "pip";
const active = (a) => is(a) && !a.defeated && !a.fled && !a.notArrived && !a.escaped;
const allowed = new Set(["move", "end", "stall", "respond", "pipStudy", "pipExit"]);
function enforce(s) {
  for (const a of Object.values(s.actors || {})) {
    if (!is(a)) continue;
    a.category = "pip"; a.side = "bystander"; a.ai = "pip"; a.controller = "ai";
  }
}
function nearestExit(s, a, h) {
  if (!s.arena) return null;
  if (a.pip?.exit) return a.pip.exit;
  const spots = [...(s.arena.spawns?.exit || [])];   // authored exits first; the player's own start tiles never count (a one-tile trip home is not a trip)
  if (!spots.length && s.arena.w && s.arena.h) {
    for (let y = 0; y < s.arena.h; y++) for (let x = 0; x < s.arena.w; x++) {
      if (x === 0 || y === 0 || x === s.arena.w - 1 || y === s.arena.h - 1) spots.push([x, y]);
    }
  }
  const open = spots.filter((at) => { try { return h && !h.tileAt(s, ...at).blocksMove; } catch { return true; } });
  if (!open.length) return null;
  const from = [a.x, a.y];
  return open.map((at) => ({ at, d: Math.abs(at[0] - from[0]) + Math.abs(at[1] - from[1]) })).sort((p, q) => q.d - p.d)[0].at;   // the way home is across the map: the farthest open edge tile, far enough for the four studies (Bightline EX rework 2)
}
function subjects(s, h) {
  const out = [];
  for (const u of Object.values(s.actors || {})) {
    if (!u || u.defeated || u.fled || u.notArrived || is(u)) continue;
    out.push({ id: u.id, name: u.name || u.id, kind: u.character === "player" || u.side === "player" ? "ally" : u.side === "enemy" ? "foe" : "wild", x: u.x, y: u.y, unit: true });
  }
  for (const o of s.arena?.objects || []) {
    if (!o || o.hp == null || o.hp <= 0 || o.blocksMove) continue;
    out.push({ id: o.id, name: o.name || o.species || h.plantInfo?.(o)?.name || o.type || "Plant", kind: "plant", x: o.x, y: o.y });   // CC1 rework 5: studied by the display name, never the code type
  }
  return out;
}
function studyOptions(s, a, h) {
  if (!active(a)) return [];
  const taken = new Set((a.pip?.studies || []).map((t) => t.id));
  return subjects(s, h).filter((t) => {
    if (taken.has(t.id)) return false;
    if (Math.abs(t.x - a.x) + Math.abs(t.y - a.y) > R.studyRange) return false;
    if (!h.hasSight(s, a.x, a.y, t.x, t.y)) return false;
    if (t.unit && !h.dreamSame(s, a, t.id)) return false;
    return true;
  }).filter(() => {
    for (const u of Object.values(s.actors || {})) {
      if (!u || u.defeated || u.fled || u.notArrived || u.side !== "enemy") continue;
      if (Math.abs(u.x - a.x) + Math.abs(u.y - a.y) <= R.foeTooClose) return false;
    }
    return true;
  });
}
function photoAp(h, a) {
  return Math.ceil(R.studyCostAp * (h.costMul ? h.costMul(a, "pipStudy") : 1));
}
function study(s, a, act, h) {
  if (!active(a)) return `${a.name || "Pip"} cannot study now.`;
  const want = act.subject;
  const options = studyOptions(s, a, h);
  const t = options.find((o) => o.id === want) || null;
  if (!t) return `${a.name || "Pip"} has nothing new to study in reach.`;
  if ((a.pip?.lastStudyTurn ?? -1) === a.ownerTurns) return `${a.name || "Pip"} already studied this turn.`;
  if ((a.tempo || 0) < photoAp(h, a)) return "Studying takes attention Pip does not have.";
  a.tempo -= photoAp(h, a);
  a.pip.lastStudyTurn = a.ownerTurns;
  a.pip.studies.push({ id: t.id, round: s.round });
  ((s.pipTrip ||= {}).log ||= []).push({ id: t.id, round: s.round });
  const shown = Math.min(a.pip.studies.length, R.studiesToFruitful);   // CC1 rework 5: the count stops at 4 of 4
  h.log(s, { kind: "pipStudy", actor: a.id, tiles: [[a.x, a.y]], text: `${a.name || "Pip"} studies ${t.name} (${shown} of ${R.studiesToFruitful}).`, why: [`${shown} of ${R.studiesToFruitful} studies.`] });
  if (a.pip.studies.length >= R.studiesToFruitful) {
    s.pipTrip.fruitful = true;
    h.log(s, { kind: "pipStudy", actor: a.id, tiles: [[a.x, a.y]], text: `${a.name || "Pip"} has everything he came for.`, why: ["four studies: the trip pays."] });
  }
}
function exit(s, a, act, h) {
  if (!active(a)) return `${a.name || "Pip"} cannot leave now.`;
  const door = nearestExit(s, a, h) || [a.x, a.y];
  a.x = door[0]; a.y = door[1];
  a.escaped = true; a.defeated = true; a.leaveReason = "walks home with his notes"; a.tempo = 0;
  h.log(s, { kind: "exit", actor: a.id, tiles: [[a.x, a.y]], text: `${a.name || "Pip"} walks home with his notes.`, why: ["exit reached: out of the fight, alive."] });
  h.checkOutcome?.(s);
}
function carryHome(s, a, h, src) {
  if (!is(a) || a.pip?.carriedHome) return;
  a.pip.carriedHome = true;
  ((s.pipTrip ||= {}).hurtByPlayer ||= false);
  if (src?.id === "player" || src?.side === "player") s.pipTrip.hurtByPlayer = true;
  a.defeated = true; a.leaveReason = "carried home"; a.tempo = 0;
  h.log(s, { kind: "pip", actor: a.id, tiles: [[a.x, a.y]], text: `${a.name || "Pip"} is carried home.`, why: ["struck down to 0: out of the fight, alive; the trip reads failed, and no kill is credited."] });
  h.checkOutcome?.(s);
}
function hurt(s, a, amount, h, src) {
  if (!is(a) || !(amount > 0) || a.defeated) return;
  if (a.lf <= 0) carryHome(s, a, h, src);
}
function spawn(s, h, { at, id = "pip" } = {}) {
  if (!h || s.actors[id]) return null;
  const same = (a, b) => a[0] === b[0] && a[1] === b[1];
  const open = (p) => !h.tileAt(s, ...p).blocksMove && !h.actorAt(s, ...p) && !h.barrierAt(s, ...p) && !(s.wild || []).some((w) => w.form === "unit" && same([w.x, w.y], p)) && !Object.values(s.actors).some((u) => u && !u.defeated && same([u.x, u.y], p));
  const placed = (() => {
    if (at && open(at)) return at;
    const spots = [];
    for (let y = 0; y < (s.arena?.map?.length || 0); y++) {
      for (let x = 0; x < (s.arena?.map?.[y]?.length || 0); x++) {
        if (open([x, y])) spots.push([x, y]);
      }
    }
    const px = s.actors.player?.x ?? 0, py = s.actors.player?.y ?? 0;
    spots.sort((p, q) => (Math.abs(p[0] - px) + Math.abs(p[1] - py)) - (Math.abs(q[0] - px) + Math.abs(q[1] - py)));
    return spots[0] || null;
  })();
  if (!placed) return null;
  const a = { id, name: "Pip", character: "pip", category: "pip", side: "bystander", sprite: "pip", level: 1, xp: 0,
    lf: 40, maxLF: 40, tempo: 80, tempoCapacity: 80, bankedTempo: 0, tempoDebt: 0, tempoSpent: 0, actionsThisTurn: 0, x: placed[0], y: placed[1], ai: "pip", controller: "ai", ownerTurns: 0,
    status: {}, injuries: { head: { g: 0, s: false, c: 0 }, arms: { g: 0, s: false, c: 0 }, legs: { g: 0, s: false, c: 0 } },
    pip: { exit: nearestExit(s, { x: placed[0], y: placed[1], pip: {} }, h), studies: [], lastStudyTurn: -1, carriedHome: false } };
  s.actors[id] = a;
  if (!s.order.includes(id)) s.order.splice(Math.max(1, s.order.indexOf("player") + 1), 0, id);
  s.disclosures[id] = {}; s.knowledge[id] = {}; s.observedAbilities[id] = [];   // the page reads these per actor (ui.js disclosures rebound): without them the battle drops to the menu
  for (const other of Object.keys(s.actors)) (s.knowledge[other] ||= {})[id] = { secondary: true, lens: true, abilities: {} };
  enforce(s);
  (s.pipTrip ||= { studies: 0, subjects: [], ending: null, fruitful: false, hurtByPlayer: false }).subjects ||= [];
  h.log(s, { kind: "pip", actor: id, tiles: [[a.x, a.y]], text: "Pip tags along, notebook out.", why: ["the ward: keep him standing until the clock."] });
  return a;
}
function settle(s, h) {
  enforce(s);
  for (const a of Object.values(s.actors || {})) {
    if (!is(a)) continue;
    const trip = (s.pipTrip ||= { studies: 0, subjects: [], ending: null, fruitful: false, hurtByPlayer: false });
    trip.studies = (a.pip?.studies || []).length;
    trip.subjects = (a.pip?.studies || []).map((t) => t.id);
    if (a.pip?.carriedHome) trip.ending = "hurt";
    else if (a.escaped) trip.ending = trip.studies >= R.studiesToFruitful ? "fruitful" : "unfruitful";
    else if (a.defeated) trip.ending = "lost";
    else if (s.outcome?.winner === "player") { trip.timeUp = true; trip.ending = trip.studies >= R.studiesToFruitful ? "fruitful" : "unfruitful"; }   // R-20261223-08: the clock ran out with him standing, so he goes home from there
    if (!trip.ending) continue;
    const line = trip.timeUp ? (trip.ending === "fruitful" ? "Time is up. Pip is safe, and his research is done." : "Time is up. Pip is safe, but his research is not finished.")
      : trip.ending === "fruitful" ? `${a.name || "Pip"} brings his notes home: the trip pays.`
      : trip.ending === "unfruitful" ? "Pip came home safe, with too little to show."   // CC1 rework 5 (R-20261223-07): the spec line, never "failed"
      : trip.ending === "hurt" ? `${a.name || "Pip"} is carried home: the trip reads failed.`
      : `${a.name || "Pip"} did not make it home.`;
    h.log(s, { kind: "pip", actor: a.id, tiles: [[a.x, a.y]], text: line, why: [`ending: ${trip.ending}.`] });
  }
}
function decide(s, a, h) {
  if (!active(a)) return { type: "end", actor: a.id };
  if (a.phase === "response" || s.phase === "response") return { type: "respond", actor: a.id, response: "none" };
  const door = nearestExit(s, a, h);
  if (door && a.x === door[0] && a.y === door[1]) return { type: "pipExit", actor: a.id };
  const options = studyOptions(s, a, h);
  if (options.length && (a.tempo || 0) >= photoAp(h, a) && (a.pip?.lastStudyTurn ?? -1) !== a.ownerTurns) {
    return { type: "pipStudy", actor: a.id, subject: options[0].id };
  }
  if (door) {
    const here = Math.abs(a.x - door[0]) + Math.abs(a.y - door[1]);
    const steps = h.moveOptions(s, a.id).filter((m) => m.tempoCost <= (a.tempo || 0));
    const along = steps.filter((m) => Math.abs(m.to[0] - door[0]) + Math.abs(m.to[1] - door[1]) < here)
      .sort((p, q) => (Math.abs(p.to[0] - door[0]) + Math.abs(p.to[1] - door[1])) - (Math.abs(q.to[0] - door[0]) + Math.abs(q.to[1] - door[1])));
    if (along.length) return { type: "move", actor: a.id, to: along[0].to };
  }
  return { type: "end", actor: a.id };
}
return { is, active, allowed, enforce, spawn, hurt, carryHome, study, studyOptions, exit, decide, settle, subjects, RULES: R };
});
