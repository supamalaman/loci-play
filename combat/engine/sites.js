"use strict";
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("../terrain/sites-data.js"));
  else root.ConceptCombatSites = factory(root.ConceptCombatSitesData);
})(typeof self !== "undefined" ? self : this, function (data) {
  function create(id) {
    const def = data?.[id];
    if (!def) return null;
    const tiles = def.tiles.map(at => [...at]);
    const stacks = Object.fromEntries(tiles.map((at, index) => [at.join(","), def.layers.map(layer => ({
      ...layer,
      evidence: index === 1 && layer.id === "construction" ? `${layer.evidence} At its center, a socket the size of a thumb.` : layer.evidence,
      holds: null, documentedBy: {}, lostFor: {},
    }))]));
    return { id: def.id, tiles, stacks, recovered: [] };
  }
  function disturb(s, tiles) {
    if (s.preview || !s.site) return [];
    const lost = [];
    const sides = [...new Set(Object.values(s.actors || {}).map(a => a.side).filter(Boolean))];
    for (const at of tiles || []) {
      const layer = s.site.stacks[at.join(",")]?.[0];
      if (!layer) continue;
      for (const side of sides) if (!layer.documentedBy[side] && !layer.lostFor[side]) {
        layer.lostFor[side] = true;
        lost.push({ at: [...at], side });
      }
    }
    return lost;
  }
  return { create, disturb };
});
