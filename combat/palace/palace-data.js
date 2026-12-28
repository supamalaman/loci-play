"use strict";
// The Mind Palace visit, slice MP1 (codex-mind-palace-visit-spec, MP1): a walkable interior with the Palace summons as
// true-form figures and two topics each. Palace layout, wings, slots and authored room lines. palace.js builds the
// resident roster from the account; palace-ui.js mounts town/town.js here. Tenant rooms arrive with MP2: the tenant wing
// below is a closed marker, and Aziza's authored line waits with it (NOTE decision).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatPalaceData = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const SIZE = 16;

  // Indoor floor: carpet hall, stone promenades, marble elsewhere.
  function surfaceAt(x, y) {
    if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return null;
    if (x >= 5 && x <= 10 && y >= 8 && y <= 13) return "carpet";
    if ((x >= 1 && x <= 2) || (x >= 13 && x <= 14) || y <= 1) return "stone";
    return "marble";
  }
  const GROUND = { marble: ["#cfc4ae", "#c2b69e"], carpet: ["#8e3b46", "#80343e"], stone: ["#6f6a63", "#655f58"] };

  // at: footprint top (back) corner. size: tiles. opens: door id for town onOpen. The tenant wing is decor (MP2).
  const buildings = [
    { id: "gate", name: "Palace Gate", sprite: "objects/monument", at: [7, 14], size: 2, opens: "leave", verb: "Return to the entry" },
    { id: "pillar-w", name: "Gate Pillar", sprite: "objects/pillar", at: [5, 14], size: 1 },
    { id: "pillar-e", name: "Gate Pillar", sprite: "objects/pillar", at: [10, 14], size: 1 },
    { id: "bed-a", name: "Garden Bed", sprite: "objects/hedge", at: [12, 2], size: 1 },
    { id: "bed-b", name: "Garden Bed", sprite: "objects/hedge", at: [13, 6], size: 1 },
    { id: "arch-napoleon", name: "Council Alcove", sprite: "objects/pillar", at: [1, 0], size: 2 },
    { id: "arch-kobe", name: "Council Alcove", sprite: "objects/pillar", at: [4, 0], size: 2 },
    { id: "arch-aristotle", name: "Council Alcove", sprite: "objects/pillar", at: [7, 0], size: 2 },
    { id: "arch-goethe", name: "Council Alcove", sprite: "objects/pillar", at: [10, 0], size: 2 },
    { id: "arch-genghis", name: "Council Alcove", sprite: "objects/pillar", at: [13, 0], size: 2 },
    { id: "mark-grotto", name: "Fungal Grotto", sprite: "objects/log", at: [0, 5], size: 1 },
    { id: "mark-seat", name: "High Seat", sprite: "objects/cairn", at: [0, 8], size: 1 },
    { id: "mark-stage", name: "Masquerade Stage", sprite: "objects/bench", at: [0, 11], size: 1 },
    { id: "mark-accord", name: "Living Accord", sprite: "objects/campfire", at: [15, 8], size: 1 },
    { id: "mark-senate", name: "Senate", sprite: "objects/cistern", at: [15, 11], size: 1 },
    { id: "mark-playroom", name: "Inner Child's Playroom", sprite: "objects/bench", at: [14, 5], size: 1 },
    { id: "mark-tenants", name: "Tenant Wing", sprite: "objects/fence", at: [15, 4], size: 1 },
    { id: "mark-mosaic", name: "Mosaic Alcove", sprite: "objects/cairn", at: [6, 9], size: 2 },
  ];

  // Resident standing slots by wing: fixed positions with a legal talk spot each (tests/palace.test.mjs: clearance).
  // Council and living slots fill in fixed room order; overflow spills by resident id.
  // Everybody stands at their battle size (R-20261227-22), so nobody may stand in front of somebody else, nor a landmark:
  // tests/palace.test.mjs measures the pictures with everyone home, and fails for a newcomer who is too big for their place.
  const WINGS = {
    throne: { slots: [[5, 6]] },
    boundary: { slots: [[10, 8.5]] },
    garden: { slots: [[12, 6]] },
    playroom: { slots: [[15.5, 7]] },
    council: { slots: [[2.5, 3.5], [5.5, 3.5], [8.5, 3], [11.5, 3.5], [14.5, 3.5]] },
    living: { slots: [[2.5, 6.5], [2.5, 9.5], [12.5, 9.5], [2.5, 12.5], [14.5, 12.5]] },
    mosaic: { slots: [[7.5, 7.5]] },
    tenant: { slots: [[9.5, 6], [9.5, 13]] },
    overflow: { slots: [[6, 12], [9, 10.5], [4, 15.5], [12, 13], [15, 10], [15.5, 15.5], [11.5, 15.5]] },
  };
  const ROOM_WING = {
    "throne-hall": "throne", "perimeter-wall": "boundary", "garden-of-care": "garden", "playroom": "playroom",
    "council-napoleon": "council", "council-kobe": "council", "council-aristotle": "council", "council-goethe": "council",
    "council-genghis": "council", "fungal-grotto": "living", "high-seat": "living", "masquerade-stage": "living",
    "living-accord": "living", senate: "living",
  };
  const ROOM_ORDER = ["council-aristotle", "council-genghis", "council-goethe", "council-kobe", "council-napoleon",
    "fungal-grotto", "high-seat", "living-accord", "masquerade-stage", "senate"];

  // Authored room lines (spec section "Talk to the residents"). Every other resident falls back to identity text.
  const ROOM_LINES = {
    mitsuko: "Leave the bench clear. Someone always needs a moment before they're ready to speak.",
    the_king: "I moved the throne back. There's room for one more chair now.",
    mosaic: "The first tile from each foe stays with me. The same foe can't give me another.",
    "tenant:aziza": "The hall will take you back outside. My door is the one I leave open.",
  };

  const TOPICS = [
    { id: "room", label: "How is your room?" },
    { id: "know", label: "What should I know?" },
  ];

  const start = { at: [7.5, 13.5], facing: { back: true, left: false } };   // hall entry, facing the hall

  return { SIZE, surfaceAt, GROUND, buildings, WINGS, ROOM_WING, ROOM_ORDER, ROOM_LINES, TOPICS, start, TILE_W: 64, TILE_H: 32 };
});
