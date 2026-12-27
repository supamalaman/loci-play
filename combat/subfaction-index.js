"use strict";
// Index crew wall. Membership is stamped on each character in content.js. This only groups
// them for the Index, and it leaves the benchmark instrument off the wall.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatSubfactions = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const HIDDEN = new Set(["control", "sage", "navy_officer", "tech_fighter", "heavy_soldier"]);   // AP-01: SAGE.md invisibility — tagged like Control, off the wall like Control. The pursuit's two leaders (PP5) come onto it with PP3; its Heavy Soldier (PP2) stays off, like the Soldier's other kits.

  function subtitle(ch) {
    if (ch.randomEventOnly) return "Event only";
    const label = ch.configs && ch.configs[0] && ch.configs[0].label;
    if (label) return label;
    return [ch.primary, ch.secondary].filter(Boolean).join(" + ");
  }

  // Crew standing CS3 (claude-crew-standing-spec section 5): the wall names each crew's tier.
  const tierFor = (n) => n < 25 ? "Hostile" : n < 45 ? "Cold" : n < 60 ? "Neutral" : n < 75 ? "Warm" : "Trusted";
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
  function wall(characters, subfactions, subcrews, standing = null, reasons = null, grudgeAt = null) {
    const byCrew = {}, scoreOf = (key) => Number.isFinite(standing[key]) ? standing[key] : 50;
    const grudge = (key) => Number.isFinite(grudgeAt) && scoreOf(key) <= grudgeAt;   // CS4: the wall says who holds one (rules.crewStanding.grudge.at)
    for (const [id, ch] of Object.entries(characters || {})) {
      if (!ch || HIDDEN.has(id) || !ch.subfaction) continue;
      const key = ch.standingKey;
      (byCrew[ch.subfaction] ||= []).push({
        id, name: ch.name || id, sprite: ch.sprite || "", eventOnly: !!ch.randomEventOnly, sub: subtitle(ch),
        subcrew: (ch.subcrew && subcrews && subcrews[ch.subcrew] && subcrews[ch.subcrew].name) || "",
        ...(standing && key ? {
          tier: tierFor(scoreOf(key)), grudge: grudge(key), valuesNote: valuesText(id, ch),
          why: typeof reasons?.[key] === "string" ? reasons[key] : "",
        } : {}),
      });
    }
    for (const list of Object.values(byCrew)) list.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
    return Object.entries(subfactions || {}).filter(([, meta]) => meta.wall !== false).map(([id, meta]) => ({
      id, name: meta.name, blurb: meta.blurb || "",
      values: meta.values ? { honors: (meta.values.honors || []).slice(), scorns: (meta.values.scorns || []).slice() } : null,
      valuesNote: valuesText(id, meta),
      members: byCrew[id] || [],
      ...(standing ? { tier: id === "rogues" ? null : tierFor(scoreOf(id)), grudge: id !== "rogues" && grudge(id) } : {}),
    }));
  }

  // Crew standing CS3 (claude-crew-standing-spec section 5): the results card's one line, from the battle's
  // reputation log. Empty when nothing moved.
  const standingSummary = (log, subfactions, characters) => {
    const sums = new Map();
    for (const e of log || []) {
      if (e?.kind !== "reputation" || !e.subfaction || !Number.isFinite(e.delta)) continue;
      sums.set(e.subfaction, (sums.get(e.subfaction) || 0) + e.delta);
    }
    if (!sums.size) return "";
    const fmt = (d) => `${d < 0 ? "−" : "+"}${Math.abs(d)}`;   // the minus is U+2212, as the spec writes it
    const name = (key) => key.startsWith("person:") ? characters?.[key.slice(7)]?.name || "Independent" : subfactions?.[key]?.name || key;
    return `Crew standing: ${[...sums].map(([sub, d]) => `${name(sub)} ${fmt(d)}`).join(", ")}`;
  };
  // The line under a member's name on a wall card and in the crew nav: the sub-crew name, then the subtitle (CS0).
  const cardSub = (m) => [m && m.subcrew, m && m.sub].filter(Boolean).join(" · ");

  return { wall, cardSub, tierFor, standingSummary, hidden: [...HIDDEN] };
});
