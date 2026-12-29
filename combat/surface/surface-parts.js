"use strict";
// Forum's short lists (FS4b): six techniques are put together by the player before they go anywhere. Photomontage, Final Chapter, Prototype and
// Recombine are built from techniques seen in the battle; Parallel Prep and Everything in Its Place are a plan of stations. This file asks one
// question at a time and lists only answers the engine accepts: an answer is here because a whole move that starts with it passed the engine's
// own preview. It reads the engine's answers and changes nothing.
//
//   uses(ability)                              → is it one of the six?
//   ready(E, s, id, ability)                   → { ok, why }: can it be put together and used now? why is empty when only the reach is missing
//   step(E, s, id, ability, picked)            → the next question, or null when nothing can follow: { ask, options: [{ label, note, pick } | { label, note, action }] },
//                                                or { ask, before, after, choices: [{ at, tiles, pick }] } for a tile (surface-map.js draws it)
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(() => require("../content.js"), () => require("../mise/mise.js"));
  else root.ConceptCombatSurfaceParts = factory(() => root.ConceptCombatContent, () => root.ConceptCombatMise);
})(typeof self !== "undefined" ? self : this, function (content, mise) {
  const STATIONS = new Set(["parallelPrep", "everythingInItsPlace"]);   // Rack and Label is one station on one tile: the large map alone asks for it
  const def = (t) => content().abilities[t], kindOf = (ability) => (STATIONS.has(ability) ? "stations" : def(ability)?.target === "composite" ? def(ability).effect : null);
  const uses = (ability) => !!kindOf(ability);
  const accepted = (E, s, action) => { try { return E.preview(s, action).ok; } catch (_) { return false; } };
  const last = (a) => a[a.length - 1];

  // ── the four built from techniques seen ──
  const BEFORE = {
    montage: "It needs three techniques you have seen used in this battle, and they have to fit together.",
    prototype: "It copies a basic attack you have seen used in this battle.",
    recombine: "It needs basic attacks that travel the same way, your own or ones you have seen in this battle.",
  };
  const TRAVELS = { line: "in a straight line", placed: "lands where you aim", routed: "finds its way round", field: "spreads out from you" };
  const COVERS = { single: "one target", line: "a line", plus: "a cross", radius: "a circle" };
  const SETTLED = { montage: 2, prototype: 1, recombine: 1 };   // how many parts settle the reach
  const optionOf = { montage: "montageParts", recombine: "recombineParts" };
  const optsFor = (kind, parts) => (kind === "prototype" ? { prototypeSource: parts[0] } : { [optionOf[kind]]: parts });
  const plain = (d) => d.tier === "basic" && (!d.timing || d.timing === "immediate") && !d.announce && d.effect === "damage" && d.target === "enemy" && d.area?.shape === "single" && Number.isFinite(d.potency);
  // Who may stand in each place. The engine has the last word on every whole move; this only keeps the lists from trying hopeless ones.
  const FITS = [(d) => TRAVELS[d.delivery], (d) => COVERS[d.area?.shape], (d) => d.effect === "damage" && Number.isFinite(d.potency)];
  const ASKS = ["How does it travel? Like…", "What does it cover? Like…", "What does it do? Like…"];

  function partsOf(E, s, id, ability) {
    const kind = kindOf(ability), seen = (s.observedAbilities?.[id] || []), pool = [...new Set(kind === "recombine" ? [...E.abilitiesOf(s, id), ...seen] : seen)].filter((t) => def(t)), most = kind === "prototype" ? 1 : 3;
    const could = (at) => pool.filter((t) => (kind === "montage" ? FITS[at](def(t)) : plain(def(t))));
    const asked = new Map();   // one reading of the engine per set of parts
    const aim = (parts) => { const k = parts.join(); if (!asked.has(k)) { let tg = null; try { tg = E.targeting(s, id, ability, optsFor(kind, parts)); } catch (_) { tg = null; } asked.set(k, tg); } return asked.get(k); };
    const whole = (parts) => { const m = aim(parts)?.m; return !!m && !m.montageInvalid && !m.prototypeInvalid && !m.recombineInvalid; };
    // Whom the finished technique can be used on now.
    function targets(parts) {
      const tg = aim(parts), opts = optsFor(kind, parts); if (!tg) return [];
      const out = [], had = new Set(), me = s.actors[id];
      const add = (label, target) => { const action = { type: "ability", actor: id, ability, target, ...opts }; if (accepted(E, s, action)) out.push({ label, note: `${tg.m.potency} potency`, action }); };
      if (tg.selfCast) { add("Everyone in reach", [me.x, me.y]); return out; }
      for (const t of tg.legal || []) {
        const u = Object.values(s.actors).find((x) => !x.defeated && x.x === t.at[0] && x.y === t.at[1]);
        if (u && !had.has(u.id)) { had.add(u.id); add(u.name, t.at); }
      }
      return out;
    }
    // Can these first parts still become a technique (`reach`: one with somebody to use it on)? Whom it reaches is settled by a montage's first two parts and by Recombine's first, so past those one whole technique answers for all.
    function leads(parts, reach) {
      if (parts.length && (kind !== "montage" || parts.length === 3) && whole(parts)) return !reach || targets(parts).length > 0;
      if (parts.length >= most) return false;
      for (const t of could(parts.length)) {
        if (parts.includes(t)) continue;
        if (parts.length >= SETTLED[kind] && whole([...parts, t])) return leads([...parts, t], reach);
        if (leads([...parts, t], reach)) return true;
      }
      return false;
    }
    const noteFor = (t, at) => (kind !== "montage" ? "" : at === 0 ? TRAVELS[def(t).delivery] : at === 1 ? COVERS[def(t).area.shape] : `${def(t).potency} potency`);
    const next = (parts) => could(parts.length).filter((t) => leads([...parts, t], true)).map((t) => ({ label: def(t).name, note: noteFor(t, parts.length), pick: t }));
    return { kind, most, whole, targets, leads, next };
  }
  function buildStep(E, s, id, ability, picked) {
    const P = partsOf(E, s, id, ability), adding = last(picked) === MORE, parts = picked.filter((p) => p !== MORE), done = parts.length && !adding && (P.kind !== "montage" || parts.length === 3) ? P.targets(parts) : [];
    if (done.length) {
      const extra = P.kind === "recombine" && parts.length < P.most && P.next(parts).length ? [{ label: "Add another part", note: "", pick: MORE }] : [];
      return { ask: `${parts.map((t) => def(t).name).join(" + ")}: on whom?`, options: [...done, ...extra] };
    }
    const options = parts.length < P.most ? P.next(parts) : [];
    if (!options.length) return null;
    return { ask: P.kind === "montage" ? ASKS[parts.length] : P.kind === "prototype" ? "Copy which attack?" : parts.length ? `${parts.map((t) => def(t).name).join(" + ")}, with…` : "Which attack first?", options };
  }

  // ── the two that plan stations ──
  const MORE = "+";   // "add another", as a pick
  const FIELDS = ["beneficiary", "technique", "at"];
  // The picks in order, as stations: who, which technique, which tile; the last one may be half filled.
  const stationsOf = (picked) => picked.filter((p) => p !== MORE).reduce((out, p, i) => { if (i % 3 === 0) out.push({}); last(out)[FIELDS[i % 3]] = p; return out; }, []);
  function planOf(E, s, id, ability) {
    const [least, most] = mise().RULES.counts[ability], me = s.actors[id], friends = Object.values(s.actors).filter((u) => u.side === me.side && !u.defeated && !u.escaped && !u.notArrived);
    let tiles = []; try { tiles = (E.targeting(s, id, ability).legal || []).map((t) => t.at); } catch (_) { tiles = []; }
    const names = (who) => [...E.abilitiesOf(s, who).filter((t) => ["basic", "refined"].includes(def(t)?.tier)), "strike"];
    const values = { beneficiary: () => friends.map((u) => u.id), technique: (st) => names(st.beneficiary), at: () => tiles };
    const actionFor = (stations, order = [0, 1]) => ({ type: "ability", actor: id, ability, target: stations[0].at, stations, order, announce: ability === "everythingInItsPlace" });
    // The first whole plan the engine accepts that starts with these stations. Which tile is free doesn't depend on who or what, so a tile nobody has picked yet is only ever the next free one.
    function finish(stations) {
      const all = stations.map((x) => ({ ...x })); while (all.length < least) all.push({});
      const gap = all.find((x) => FIELDS.some((f) => x[f] == null)); if (!gap) { const action = actionFor(all); return accepted(E, s, action) ? action : null; }
      const field = FIELDS.find((f) => gap[f] == null), taken = all.filter((x) => x !== gap).map((x) => String(x[field]));
      for (const value of values[field](gap)) {
        if (field !== "technique" && taken.includes(String(value))) continue;
        gap[field] = value; const got = finish(all); if (got) return got;
        if (field === "at") return null;
      }
      return null;
    }
    return { least, most, values, finish, actionFor };
  }
  const techName = (t) => (t === "strike" ? "Strike" : def(t).name);
  function planStep(E, s, id, ability, picked) {
    const P = planOf(E, s, id, ability), adding = last(picked) === MORE, stations = stationsOf(picked), open = last(stations), whole = stations.length && FIELDS.every((f) => open[f] != null), who = (x) => (x === id ? "You" : s.actors[x].name);
    if (whole && !adding && stations.length >= P.least) {
      const lines = stations.map((x) => `${who(x.beneficiary)}: ${techName(x.technique)}`).join("; "), options = [];
      const near = ability === "parallelPrep" && s.actors[id].primary === "mise_en_place" && s.actors[id].secondary === "pipeline" && E.geometry.dist(s, ...stations[0].at, ...stations[1].at) <= mise().RULES.sequenceReach;
      if (near) for (const order of [[0, 1], [1, 0]]) options.push({ label: `${who(stations[order[0]].beneficiary)} first`, note: techName(stations[order[0]].technique), action: P.actionFor(stations, order) });
      else options.push({ label: "Prepare", note: "", action: P.actionFor(stations) });
      if (stations.length < P.most && P.finish([...stations, {}])) options.push({ label: "Add a station", note: "", pick: MORE });
      const ok = options.filter((o) => !o.action || accepted(E, s, o.action)); return ok.length ? { ask: near ? `${lines}. Who goes first?` : `${lines}. Ready?`, options: ok } : null;
    }
    const now = whole || !stations.length ? {} : open, before = whole || !stations.length ? stations : stations.slice(0, -1), field = FIELDS.find((f) => now[f] == null), n = before.length + 1, where = P.most > 1 ? `Station ${n}: ` : "";
    const good = P.values[field](now).filter((value) => P.finish([...before, { ...now, [field]: value }]));
    if (!good.length) return null;
    if (field === "at") return { ask: `${where}where?`, before: "Pick a lit tile for the station.", after: ability === "everythingInItsPlace" ? `From next round, once every foe has had a turn, ${who(now.beneficiary) === "You" ? "you" : who(now.beneficiary)} can use ${techName(now.technique)} on or beside this tile for less AP.` : `From next round, ${who(now.beneficiary) === "You" ? "you" : who(now.beneficiary)} can use ${techName(now.technique)} on this tile for less AP.`, choices: good.map((at) => ({ at, tiles: [at], pick: at })) };
    if (field === "beneficiary") return { ask: `${where}who is it for?`, options: good.map((x) => ({ label: who(x), note: "", pick: x })) };
    const cost = (t) => (t === "strike" ? s.rules.actionCosts.strike : E.manifest(s, now.beneficiary, t).tempoCost);
    return { ask: `${where}which technique?`, options: good.map((t) => ({ label: techName(t), note: `${cost(t)} AP now`, pick: t })) };
  }

  function step(E, s, id, ability, picked = []) { return STATIONS.has(ability) ? planStep(E, s, id, ability, picked) : buildStep(E, s, id, ability, picked); }
  function ready(E, s, id, ability) {
    if (STATIONS.has(ability)) {
      if (planOf(E, s, id, ability).finish([])) return { ok: true, why: "" };
      let why = ""; try { why = E.preview(s, { type: "ability", actor: id, ability, target: [s.actors[id].x, s.actors[id].y], announce: ability === "everythingInItsPlace" }).error || ""; } catch (_) { why = ""; }
      return { ok: false, why: why || "There is nothing worth preparing right now." };
    }
    const P = partsOf(E, s, id, ability);
    return P.leads([], true) ? { ok: true, why: "" } : { ok: false, why: P.leads([], false) ? "" : BEFORE[P.kind] };
  }
  return { uses, ready, step, MORE };
});
