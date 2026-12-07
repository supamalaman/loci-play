"use strict";
// Authored data for AR1. Battle state is copied by engine/sites.js.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatSitesData = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const layers = [
    { id: "surface", name: "Surface deposit", material: "alien debris", evidence: "The wreck came down steeply, aimed rather than fallen. It was trying to land here." },
    { id: "occupation", name: "Buried occupation layer", material: "ceramic fragment", evidence: "A later people lived on this ground. A line runs down the sherd: a cord with a weight on it, drawn again and again." },
    { id: "construction", name: "Original construction", material: "fitted floor", evidence: "A floor of fitted stone, older than the pottery by a depth no one can measure." },
  ];
  return { crashSite: { id: "crashSite", tiles: [[4, 2], [5, 3], [6, 5]], layers } };
});
