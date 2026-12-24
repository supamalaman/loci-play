"use strict";
// The Cartoon Cataclysm encounter (muse-cartoon-cataclysm-spec#CC1): the setup
// menu button opens the cartoonCataclysm scenario (Protect Pip); the arrive
// film entry rides the invasion film shape until CU cuts the media.
(function(root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatCataclysm = factory();
})(typeof self !== "undefined" ? self : this, function() {
  const ENCOUNTER = "cartoonCataclysm";
  const BUTTON = "Protect Pip";
  const TITLE = "The Cartoon Cataclysm";
  const FILMS = {
    arrive: { id: "cataclysm-arrive", title: TITLE, alt: "Pip climbs the terraces with his notebook while the Agents move in.", src: null, still: null },
  };
  function filmFor(s, when) {
    if (!s || s.encounter !== ENCOUNTER || s.outcome) return null;
    if (when === "arrive") return FILMS.arrive;
    return null;
  }
  return { ENCOUNTER, BUTTON, TITLE, FILMS, filmFor };
});
