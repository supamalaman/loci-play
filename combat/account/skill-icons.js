"use strict";
// Skill icons (claude-skill-trees-spec ST2): one line drawing per skill, on a 24 by 24 field, in the colour of its frame (currentColor).
// A path string is stroked; [path, "fill"] is solid. A skill with no drawing yet shows the plain star.
//   svg(id) → markup
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatSkillIcons = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const c = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
  const dot = (x, y, r = 1.2) => [c(x, y, r) + "z", "fill"];
  const star = "M12 3l2.6 5.8 6.4.7-4.8 4.2 1.4 6.3L12 16.8 6.4 20l1.4-6.3L3 9.5l6.4-.7z";
  const heart = "M12 20C5 15 3 11.5 3 8.5A4.5 4.5 0 0 1 12 6.5 4.5 4.5 0 0 1 21 8.5C21 11.5 19 15 12 20z";
  const shield = "M12 3l7.5 2.5v6c0 4.5-3 7.7-7.5 9.5-4.5-1.8-7.5-5-7.5-9.5v-6z";
  const flame = (x, y, s) => `M${x} ${y}c${2.2 * s} ${2.4 * s} ${3 * s} ${3.6 * s} ${3 * s} ${5.4 * s}a${3 * s} ${3 * s} 0 0 1 ${-6 * s} 0c0 ${-1.8 * s} ${1 * s} ${-2.6 * s} ${3 * s} ${-5.4 * s}z`;
  const head = (x, y, r) => c(x, y, r), wave = (y) => `M3 ${y}c1.5-1.6 3-1.6 4.5 0s3 1.6 4.5 0 3-1.6 4.5 0 3 1.6 4.5 0`;
  const icons = {
    // Combat
    vitality: [heart, "M12 9v6M9 12h6"],
    vigor: [["M13.5 2.5L5 13.5h5.5L9.5 21.5 19 10h-5.8z", "fill"]],
    goodLoser: ["M6 21V4", "M6 5h11l-3 3.5 3 3.5H6", "M13 20l3-3 3 3"],
    quickHands: ["M19.5 9A8 8 0 0 0 5 8.5M4.5 15A8 8 0 0 0 19 15.5", "M5 4v4.5h4.5M19 20v-4.5h-4.5", dot(12, 12, 1.8)],
    extendedMagazine: ["M7 3h8l2 18H9z", "M9.5 7.5h4M10 11h4M10.5 14.5h4"],
    cornerWork: ["M4 4v16h16", "M8 16V9.5M8 16h6.5", ["M13 5l5 5-2 2-5-5z", "fill"], "M11.5 8.5L9 11"],
    longArm: ["M3 12h15", "M14 7.5l5 4.5-5 4.5", "M3 8.5v7M6.5 10v4"],
    rootedStance: ["M12 3v9", "M8 6.5l4-2 4 2", "M12 12c-1 4-4 4-7.5 5M12 12c1 4 4 4 7.5 5M12 12v9M9 17.5L7.5 21M15 17.5l1.5 3.5"],
    riposte: ["M4 4l12.5 12.5M20 4L7.5 16.5", "M14 19l5-5M10 19l-5-5M17 17l3 3M7 17l-3 3"],
    longBreath: ["M3 8h9.5a2.5 2.5 0 1 0-2.5-2.5", "M3 12h14.5a2.75 2.75 0 1 1-2.75 2.75", "M3 16h6.5a2.4 2.4 0 1 1-2.4 2.4"],
    movingTarget: [c(15, 12, 6.5), c(15, 12, 3.2), dot(15, 12, 1.2), "M2.5 7.5h5M1.5 12h4.5M2.5 16.5h5"],
    // Mind
    focus: [c(12, 12, 8.5), c(12, 12, 4.5), dot(12, 12, 1.6)],
    quickStudy: ["M12 6.5C9.5 4.5 6 4.5 3 5.5v13c3-1 6.5-1 9 1 2.5-2 6-2 9-1v-13c-3-1-6.5-1-9 1zM12 6.5v13", "M15 10h3.5M15 13h3.5"],
    musedUpon: ["M9 17.5c0-2.5-3-4-3-8a6 6 0 0 1 12 0c0 4-3 5.5-3 8z", "M9.5 21h5", "M12 13V9.5M10 9l2 1.5L14 9"],
    hardToRead: ["M4 6c5-2 11-2 16 0 0 7-3 13-8 14C7 19 4 13 4 6z", "M7 10.5c1.3-1 2.7-1 4 0M13 10.5c1.3-1 2.7-1 4 0", "M9.5 15.5h5"],
    dryShod: ["M6 4h6v7l7 2.5c1.5.6 2 1.5 2 3H6z", "M6 13h4", "M4 20.5h16"],
    soulChoir: [flame(12, 3.5, 1.15), flame(5.5, 10, 0.85), flame(18.5, 10, 0.85), "M4 20.5h16"],
    // Presence
    warmReception: ["M4 5h16v10.5h-8L7.5 20v-4.5H4z", ["M12 13.5c-2.7-1.9-3.5-3-3.5-4.2a1.8 1.8 0 0 1 3.5-.8 1.8 1.8 0 0 1 3.5.8c0 1.2-.8 2.3-3.5 4.2z", "fill"]],
    nameRecognition: [star, "M9 12h6"],
    bargainHall: ["M3.5 12.5V4h8.5l8.5 8.5-8.5 8.5z", dot(7.5, 8, 1.4), "M10.5 14.5l4.5-3"],
    crowdWork: [head(12, 7, 2.8), head(5.5, 9, 2.2), head(18.5, 9, 2.2), "M7 19c0-4 2-6 5-6s5 2 5 6M2.5 17.5c0-2.5 1-4 3-4M21.5 17.5c0-2.5-1-4-3-4"],
    cheerfulGiver: ["M4 11h16v9.5H4zM3 7.5h18V11H3zM12 7.5v13", "M12 7.5C9 7.5 7 6 8 4.3S12 4.5 12 7.5c0-3 3-4.9 4-3.2s-1 3.2-4 3.2z"],
    cleanBooks: ["M5 3.5h14v17H5zM8.5 3.5v17", "M11.5 12l2 2.5 3.5-5"],
    curator: ["M7 21h10M8.5 21v-6h7v6M6.5 15h11", "M12 4.5l3.5 3.5-3.5 4-3.5-4z", "M4.5 8H3M21 8h-1.5M6 3.5L5 2.5M18 3.5l1-1"],
    familiarFaces: [head(8.5, 9, 4), "M2.5 20c0-4 2.5-6 6-6s6 2 6 6", "M14.5 5.3a4 4 0 0 1 0 7.4M17 14.5c3 .6 4.5 2.5 4.5 5.5"],
    mercyLedger: ["M12 3v17M7.5 20.5h9M5 6.5h14", "M5 6.5L2.5 13h5zM19 6.5L16.5 13h5z", "M2.5 13a2.5 2.5 0 0 0 5 0M16.5 13a2.5 2.5 0 0 0 5 0"],
    bindersContract: ["M5 3h10l4 4v14H5z", "M8 8h5M8 11.5h8", c(14.5, 16.5, 2.3), "M8 16.5h2"],
    surgeonsRapport: ["M20 3.5L10.5 13l2 2L20 8.5z", "M10.5 13L4 20.5l8.5-5.5", "M5 4v6M2 7h6"],
    patientCapital: ["M6 3h12M6 21h12", "M7.5 3c0 5 3.5 6 4.5 9-1 3-4.5 4-4.5 9M16.5 3c0 5-3.5 6-4.5 9 1 3 4.5 4 4.5 9", ["M9.5 20c.5-2 1.5-3 2.5-3.5 1 .5 2 1.5 2.5 3.5z", "fill"]],
    cycleBreaker: ["M13.5 4.2A8 8 0 0 1 19.5 14.5M16.5 18.5A8 8 0 0 1 6 17.3M4.3 14A8 8 0 0 1 9 4.5", "M12.5 8l-2.5 4h4l-2.5 4"],
    // Field
    groundskeeper: ["M12 21V10", "M12 13C6.5 13 4 10 4 5c5 0 8 2.5 8 8zM12 10c0-4 2.5-6.5 8-6.5 0 5-2.5 8-8 8"],
    packrat: ["M6 9.5a6 6 0 0 1 12 0V20.5H6z", "M9.5 4V3h5v1", "M8.5 13.5h7v4h-7zM12 13.5v1.5"],
    handholds: ["M4 21v-5h5v-5h5V6h6", "M7 9V3.5M4.5 6L7 3.5 9.5 6"],
    goodCompany: ["M12 20.5a8 8 0 1 1 8-8c0 3-2 4.5-4 4.5s-3.5-1.5-3.5-3.5", "M7 7L6.5 3.5 10 5.5M14 5.5l3.5-2L17 7", dot(9.5, 10.5, 1), dot(14, 10.5, 1)],
    weatherwise: ["M7 16a4 4 0 0 1 0-8 5.5 5.5 0 0 1 10.5 1.2A3.5 3.5 0 0 1 17.5 16z", "M8 18.5l-1 2.5M12.5 18.5l-1 2.5M17 18.5L16 21"],
    sunDiscipline: [c(12, 12, 4), "M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"],
    fieldMedicsHabit: ["M3 8h18v12H3z", "M8.5 8V4.5h7V8", "M12 10.5v7M8.5 14h7"],
    hearthCook: ["M4 11h16l-1.5 9h-13z", "M2.5 11h19", "M8.5 8c-1-1.5 1-2.5 0-4.5M12 8c-1-1.5 1-2.5 0-4.5M15.5 8c-1-1.5 1-2.5 0-4.5"],
    salvagersEye: ["M2.5 12c3-5 6-7 9.5-7s6.5 2 9.5 7c-3 5-6 7-9.5 7s-6.5-2-9.5-7z", c(12, 12, 3), "M12 7.5V9M12 15v1.5M7.5 12H9M15 12h1.5"],
    kilnHands: ["M4 21V11a8 8 0 0 1 16 0v10z", "M2.5 21h19", flame(12, 10.5, 1.05)],
    huntersLicense: [c(12, 12, 7), "M12 2.5v5M12 16.5v5M2.5 12h5M16.5 12h5", dot(12, 12, 1.3)],
    nightShift: ["M19.5 14.5A8.5 8.5 0 1 1 10 3.5a7 7 0 0 0 9.5 11z", ["M17 3l.9 2.1 2.1.9-2.1.9L17 9l-.9-2.1L14 6l2.1-.9z", "fill"]],
    keeperOfHeirlooms: [c(12, 15, 6), "M9 6.5L10.5 3h3L15 6.5 12 9.5zM9 6.5h6"],
    wardOfTheWild: [shield, "M12 17v-6M12 13c-2.5 0-3.7-1.3-3.7-4 2.5 0 3.7 1.3 3.7 4zM12 12c0-2.2 1.2-3.5 3.7-3.5 0 2.5-1.2 3.5-3.7 3.5"],
    nurseryHand: ["M12 12V7M12 9C9 9 7.5 7.5 7.5 4.5c3 0 4.5 1.5 4.5 4.5zM12 8c0-2.5 1.5-4 4.5-4 0 3-1.5 4-4.5 4", "M12 12c-1 3-4 4-5 9M12 12v9M12 12c1 3 4 4 5 9", wave(18)],
    mossbond: ["M3 17a3.5 3.5 0 0 1 3.5-4 4 4 0 0 1 5.5-3 4 4 0 0 1 5.5 3 3.5 3.5 0 0 1 3.5 4z", "M3 20.5h18", "M9 9V5.5M15 9V4.5", dot(9, 4.7, 1.1), dot(15, 3.7, 1.1)],
    breakwaterMason: ["M4 5h16v9H4zM4 9.5h16M10 5v4.5M15 9.5V14M8 9.5V14", wave(18.5)],
    floeBreaker: ["M4 9l5-4.5h7L20.5 9v6L16 19.5H8L3.5 15z", "M12.5 4.5L10.5 9l3.5 3-3 3 1.5 4.5M14 12l6.5 1"],
    seaLegs: [c(12, 5, 2), "M12 7v13.5M8 10.5h8", "M4 13.5c0 4.5 3.5 7 8 7s8-2.5 8-7M2.5 15.5L4 13l2.5 1.5M21.5 15.5L20 13l-2.5 1.5"],
    widenedPalace: ["M3 10L12 3.5 21 10zM2.5 20.5h19", "M5 10v10.5M19 10v10.5M9.5 20.5V16a2.5 2.5 0 0 1 5 0v4.5"],
    mantleRack: ["M3 20V5h18v15M2 20h3m14 0h3M8 5v3l-2 2v6h4v-6L8 8m8-3v3l-2 2v6h4v-6l-2-2"],
    earlyMantle: ["M9 3a3 3 0 0 0 6 0l4 3 2 14H3L5 6zM12 11v6m-3-3 3-3 3 3"],
    paragonsSeat: ["M3.5 18.5L3 7l5 4.5L12 4.5l4 7L21 7l-.5 11.5z", "M4 21.5h16", dot(12, 14.5, 1.4)],
  };
  const draw = (p) => Array.isArray(p) ? `<path d="${p[0]}" fill="currentColor" stroke="none"/>` : `<path d="${p}"/>`;
  const svg = (id) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${(icons[id] || [star]).map(draw).join("")}</svg>`;
  return { icons, svg };
});
