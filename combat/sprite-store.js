"use strict";
// The battle page's pose sheets, loaded when a battle first asks for them (R-20261202-28; Mala, 2026-12-02: "it makes sense to only
// load the sheets the battle uses"). Before this the page loaded every character's poses when it opened, about 1,846 images,
// before it could start (found by claude-fw2-build). Presentation only: no rule, no engine state.
// create({ entries, posesOf, extrasOf, makeImage, onLoad }) returns { poses, isLoading }:
// - poses: reading poses[key] for a key in `entries` (character -> sprite folder) builds that key's set the first time, one image
//   per pose plus any popup-only special extras its package lists; keys never read load nothing. Writes (a communed package,
//   a stand-in pose) go straight through. Iterating poses visits only the sets built so far.
// - isLoading(key): the key's set exists and its idle image has not finished (a failed load counts as finished).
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
      const add = (pose) => { const img = makeImage(`combat/sprites/${folder}/${pose}.png`); img.onload = () => onLoad(key, pose); set[pose] = img; };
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
    return { poses, isLoading };
  }
  return { create };
});
