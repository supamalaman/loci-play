"use strict";
// Index crew wall. Membership is stamped on each character in content.js. This only groups
// them for the Index, and it leaves the benchmark instrument off the wall.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatSubfactions = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const HIDDEN = new Set(["control", "sage"]);   // AP-01: SAGE.md invisibility — tagged like Control, off the wall like Control

  function subtitle(ch) {
    if (ch.randomEventOnly) return "Event only";
    const label = ch.configs && ch.configs[0] && ch.configs[0].label;
    if (label) return label;
    return [ch.primary, ch.secondary].filter(Boolean).join(" + ");
  }

  const DEED_WORDS = {
    spared: "sparing a beaten foe", persuade: "coming to terms", sealed: "sealing a gated foe", presence: "winning by presence",
    trial: "winning a trial", clean: "winning with clean hands", perform: "performing for the crowd", tamed: "taming a beast",
    dirty: "the Tainted Blade", trap: "setting traps", betrayal: "turning on your own side",
    vowKept: "keeping a vow", vowBroken: "breaking a vow", civilianHarm: "harming a civilian",
  };
  const valuesText = (id, meta) => {
    if (id === "rogues") return "Each their own.";
    const v = meta && meta.values;
    if (!v) return "";
    const parts = [];
    if (v.honors && v.honors.length) parts.push(`Honors: ${v.honors.map((d) => DEED_WORDS[d] || d).join(", ")}`);
    if (v.scorns && v.scorns.length) parts.push(`Scorns: ${v.scorns.map((d) => DEED_WORDS[d] || d).join(", ")}`);
    return parts.join(" · ");
  };

  // subcrews (C.subcrews, CS0): a member of a sub-crew carries its name, shown under theirs; a member with none carries "".
  function wall(characters, subfactions, subcrews) {
    const byCrew = {};
    for (const [id, ch] of Object.entries(characters || {})) {
      if (!ch || HIDDEN.has(id) || !ch.subfaction) continue;
      (byCrew[ch.subfaction] ||= []).push({
        id, name: ch.name || id, sprite: ch.sprite || "", eventOnly: !!ch.randomEventOnly, sub: subtitle(ch),
        subcrew: (ch.subcrew && subcrews && subcrews[ch.subcrew] && subcrews[ch.subcrew].name) || "",
      });
    }
    for (const list of Object.values(byCrew)) list.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
    return Object.entries(subfactions || {}).filter(([, meta]) => meta.wall !== false).map(([id, meta]) => ({
      id, name: meta.name, blurb: meta.blurb || "",
      values: meta.values ? { honors: (meta.values.honors || []).slice(), scorns: (meta.values.scorns || []).slice() } : null,
      valuesNote: valuesText(id, meta),
      members: byCrew[id] || [],
    }));
  }

  // The line under a member's name on a wall card and in the crew nav: the sub-crew name, then the subtitle (CS0).
  const cardSub = (m) => [m && m.subcrew, m && m.sub].filter(Boolean).join(" · ");

  return { wall, cardSub, hidden: [...HIDDEN] };
});
