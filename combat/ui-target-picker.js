"use strict";
// Small immutable selection state shared by multi-target battle abilities.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatTargetPicker = factory();
})(typeof self !== "undefined" ? self : globalThis, function () {
  function create(eligible, limit, initial = []) {
    const ids = [...new Set(eligible)], max = Math.max(1, Math.floor(limit));
    return { eligible: ids, limit: max, selected: [...new Set(initial)].filter(id => ids.includes(id)).slice(0, max) };
  }
  function toggle(state, id) {
    if (!state.eligible.includes(id)) return state;
    const selected = state.selected.includes(id) ? state.selected.filter(x => x !== id)
      : state.selected.length < state.limit ? [...state.selected, id] : state.selected;
    return { ...state, selected };
  }
  return { create, toggle };
});
