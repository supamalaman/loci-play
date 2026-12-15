"use strict";
// The battle page's pose sheets, loaded when a battle first asks for them (R-20261202-28; Mala, 2026-12-02: "it makes sense to only
// load the sheets the battle uses"). Before this the page loaded every character's poses when it opened, about 1,846 images,
// before it could start (found by claude-fw2-build). Presentation only: no rule, no engine state.
// SL2 loads the battle's likely cast ahead of time, so a newcomer is seldom a puff:
// - castOf(state, data) names who could still appear, soonest first: units on their way, the forms and companions of units already
//   here, plants that can be communed with, the summons a fighter can call, the gold form. Anyone it misses loads on demand.
// - loadAhead(keys, opts) loads them one character at a time, and never while opts.busy() says the battle is still waiting for art.
// create({ entries, posesOf, extrasOf, makeImage, onLoad }) returns { poses, isLoading, has }:
// - poses: reading poses[key] for a key in `entries` (character -> sprite folder) builds that key's set the first time, one image
//   per pose plus any popup-only special extras its package lists; keys never read load nothing. Writes (a communed package,
//   a stand-in pose) go straight through. Iterating poses visits only the sets built so far.
// - isLoading(key): the key's set exists and its idle image has not finished (a failed load counts as finished).
// - has(key): the key's set was built already; asking builds nothing.
//   ui.js draws a manifesting puff for such a unit instead of its token (R-20261202-29).
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.ConceptCombatSpriteStore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  function create({ entries, posesOf, extrasOf = () => [], makeImage, onLoad = () => {} }) {
    const sets = {};
    const build = (key) => {
      const folder = entries[key], set = {};
      const add = (pose) => { const img = makeImage(`combat/sprites/${folder}/${pose}.png`); img.onload = img.onerror = () => onLoad(key, pose); set[pose] = img; };   // a picture that fails redraws too, so its unit does not stay a puff
      for (const pose of posesOf(folder)) add(pose);
      for (const pose of extrasOf(folder)) if (!set[pose]) add(pose);
      return set;
    };
    const poses = new Proxy(sets, {
      get(target, key) {
        if (typeof key === "string" && !Object.prototype.hasOwnProperty.call(target, key) && Object.prototype.hasOwnProperty.call(entries, key)) target[key] = build(key);
        return target[key];
      },
    });
    const isLoading = (key) => { const idle = sets[key]?.idle; return !!idle && !idle.complete; };
    const has = (key) => Object.prototype.hasOwnProperty.call(sets, key);
    return { poses, isLoading, has };
  }

  // data: { summons (summons-data.js summons), orbs (boss-data.js orbs), companions (rows of { of, sprite }), studyForms ({ student: [keys] }),
  //         canCommune(object) -> boolean, callable(unit) -> the summon and dream ids this unit may still call }
  function castOf(s, data = {}) {
    const units = Object.values(s?.actors || {}), here = units.filter((u) => !u.notArrived && !u.defeated), keys = new Set(), add = (k) => { if (k) keys.add(k); };
    for (const u of units.filter((x) => x.notArrived).sort((a, b) => (a.arrivesRound || 0) - (b.arrivesRound || 0))) add(u.sprite || u.character);
    for (const u of here) {
      for (const k of data.studyForms?.[u.character] || []) add(k);
      const def = data.summons?.[u.summon?.key]; add(def?.trueForm?.sprite); add(def?.maxForm?.sprite);
      for (const o of Object.entries(data.orbs || {}).filter(([id, row]) => u.orbs?.includes(id) || u.learnedForms?.includes(row.formId)).map(([, row]) => row))
        add(o.formId === "one_with_nature" ? "gaia-form" : o.spriteFor?.[u.character] || o.sprite);
      for (const row of data.companions || []) if (row.of === u.character) add(row.sprite);
      for (const b of u.beads || []) add(b.mind?.sprite);
    }
    for (const o of s?.arena?.objects || []) if (o.kind === "plant" && data.canCommune?.(o)) add(`commune-${o.type}`);
    for (const u of here) for (const id of data.callable?.(u) || []) {
      const def = data.summons?.[id];
      if (def) for (const k of def.looks || [def.sprite || id]) add(k); else if (String(id).startsWith("enemyDream:")) add(`dream-${id.slice(11)}`);   // engine/actions-summons.js callDream
    }
    if (here.some((u) => u.id === "player")) add("gold-form");
    for (const u of here) keys.delete(u.sprite);   // already drawn
    return [...keys];
  }

  // load(key) starts a character's pictures and returns its set (pose -> image), or nothing when there is none to load.
  // Returns stop(). A picture that never answers holds the line for `patience` ms at most.
  function loadAhead(keys, { load, busy = () => false, wait = (f, ms) => setTimeout(f, ms), gap = 90, patience = 4000 }) {
    const line = keys.slice(); let stopped = false, set = null, since = 0;
    const step = () => {
      if (stopped) return;
      if (set && since < patience && Object.values(set).some((img) => img && !img.complete)) { since += gap; return void wait(step, gap); }
      set = null; if (busy()) return void wait(step, gap);
      while (line.length && !set) set = load(line.shift()) || null;
      since = 0; if (set) wait(step, gap);
    };
    wait(step, gap);
    return () => { stopped = true; };
  }
  return { create, castOf, loadAhead };
});
