"use strict";
// Threat leaderboard (docs/threat-ratings.md): the rated table as data, for the
// setup screen's Top-15 board and its challenge buttons. V2_ROWS mirror the doc's
// Control v2 ladder; ROWS are the v1 record, kept for the doc and off the screen. Tiers reuse the doc's bands. Update this file when the doc
// gains a row — never the reverse (ratings are earned by sim, not edited here).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatThreatBoard = factory();
})(typeof self !== "undefined" ? self : this, function () {
  // Bands from tools/rate-threat.mjs BANDS (docs/threat-ratings.md): 15pp steps
  // around even odds. The bands move only by Mala's call; update all three together.
  const BANDS = { MIDDLE_MIN: 0.35, HIGH_MIN: 0.50, LEGEND_MIN: 0.65, OMEGA_MIN: 0.80 };
  function tierOf(rate) {
    if (rate >= BANDS.OMEGA_MIN) return "Omega";
    if (rate >= BANDS.LEGEND_MIN) return "Legend";
    if (rate >= BANDS.HIGH_MIN) return "High";
    if (rate >= BANDS.MIDDLE_MIN) return "Middle";
    return "Low";
  }
  // The Control ladder (Muse, 2026-10-20; docs/threat-ratings.md "Control ladder"): every fighter against the frozen
  // Control instrument, 32 duels + 32 three-a-side battles on the same seeds; wins of 64. Rows: [id, wins, battles, note?].
  // Order breaks ties (list() sorts by rate, then row order): a new row that ties an older one is placed below it; two new
  // rows that tie are placed by duel wins.
  // Ladder round 2026-11 (claude-ladder-qualifiers-spec; Mala R-20261115-18): the eight rows marked v1.3.566 are copied
  // from sims/ladder/2026-11.tsv; the older rows were rated on older tags. The Cyanotype Artist is out (its result was an artifact: permanentAlly, untestable as an enemy),
  // and Control's mirror is the par line, not a row.
  const ROWS = [
    ["tallyman", 63, 64, "Boss: 32/32 duels, 31/32 three-a-side"],
    ["monkey_king", 55, 64, "32/32 duels: a perfect duelist"],
    ["martial_artist", 55, 64, "31/32 duels, 24/32 in a team; ties the Monkey King"],
    ["sita", 55, 64, "Story kit; she calls Rama in. 27/32 alone, 28/32 in a team"],
    ["rama", 54, 64, "Story kit (the Kodanda bow). 32/32 duels: a perfect duelist"],
    ["hanuman", 47, 64, "Story kit. 19/32 alone, 28/32 in a team (v1.3.566)"],
    ["paladin", 44, 64, "25/32 alone, 19/32 in a team (v1.3.502, after the re-spec)"],
    ["surpanakha", 44, 64, "Story kit. 19/32 alone, 25/32 in a team (v1.3.566)"],
    ["orgonite_trooper", 43, 64, "31/32 alone, 12/32 in a team (v1.3.566)"],
    ["thief", 41, 64, "29/32 alone, 12/32 in a team"],
    ["warden", 41, 64],
    ["jatayu", 41, 64, "Story kit. 18/32 alone, 23/32 in a team (v1.3.566)"],
    ["kickboxer", 40, 64, "Strong both ways"],
    ["sasquatch", 38, 64, "Wild: meet him in the grove, the rim or the quarry"],
    ["director", 37, 64, "Better with a team (20/32)"],
    ["kumbhakarna", 37, 64, "Story kit. 21/32 alone, 16/32 in a team (v1.3.566)"],
    ["indrajit", 37, 64, "Story kit. 19/32 alone, 18/32 in a team (v1.3.566)"],
    ["starfarer", 36, 64, "Top of the new challengers"],
    ["super_heroine", 36, 64],
    ["wizard", 35, 64, "12/32 alone, 23/32 in a team; calls NPC dream monsters"],
    ["mma_fighter", 34, 64],
    ["clockwork", 33, 64, "Team climber"],
    ["white_jacket_gunner", 33, 64, "17/32 alone, 16/32 in a team (v1.3.566)"],
    ["animalTamer", 33, 64, "16/32 alone, 17/32 in a team (v1.3.566)"],
    ["knight", 29, 64],
    ["anime_protagonist", 27, 64, "9/32 alone, 18/32 in a team; brings one anime kit"],
    ["aviator_hero", 25, 64],
    ["super_hero", 25, 64],
    ["ninja", 25, 64, "18/32 alone, 7/32 in a team"],
    ["teleporter", 25, 64],
    ["student", 22, 64],
    ["barbarian", 21, 64],
    ["actor", 13, 64],
    ["shaman", 13, 64],
    ["magistrate", 13, 64, "2/32 duels: the Statute's tax doesn't bite Control"],
    ["fieldBotanist", 13, 64],
    ["pioneer", 11, 64],
    ["medusa", 9, 64],
    ["frogan", 8, 64],
    ["soldier", 7, 64],
    ["robot_mechanic", 6, 64],
    ["jiang_qing", 4, 64, "0/32 duels: the veil doesn't save her"],
    ["hedge_witch", 3, 64],
  ];
  // Control v2, round 2026-12 (claude-control-v2-spec CV3): the board the setup screen shows. A new board: no v1 row above is mixed into it.
  // Copied from sims/ladder/2026-12-v2.tsv (tests/threat-board.test.mjs compares them): [id, duels won of 32, team battles won of 32, and of
  // those the ones won moving first and moving second, 16 each]. Ranked by wins of 64, then by duels, then in row order. Control against herself is the par, not a row.
  const V2_ROWS = [
    ["tallyman", 32, 32, 16, 16],
    ["surpanakha", 32, 24, 15, 9],
    ["hanuman", 32, 18, 16, 2],
    ["warden", 32, 16, 16, 0],
    ["martial_artist", 32, 16, 2, 14],
    ["rama", 29, 16, 16, 0],
    ["paladin", 30, 14, 13, 1],
    ["orgonite_trooper", 30, 13, 8, 5],
    ["sita", 22, 20, 6, 14],
    ["jatayu", 32, 8, 8, 0],
    ["fieldBotanist", 22, 16, 14, 2],
    ["thief", 31, 1, 1, 0],
    ["monkey_king", 26, 5, 4, 1],
    ["kickboxer", 26, 5, 4, 1],
    ["treasure_hunter", 29, 1, 1, 0],
    ["kumbhakarna", 27, 0, 0, 0],
    ["snail_knight", 19, 6, 2, 4],
    ["director", 18, 7, 7, 0],
    ["bard", 15, 6, 6, 0],
    ["musician", 7, 13, 13, 0],
    ["rapper", 16, 3, 3, 0],
    ["anime_duelist", 14, 4, 4, 0],
    ["pioneer", 7, 9, 9, 0],
    ["cyph", 11, 1, 1, 0],
    ["shardback", 6, 1, 1, 0],
    ["jazz_musician", 4, 0, 0, 0],
    ["engineer", 2, 0, 0, 0],
  ];
  const V2 = { version: "v1.3.609", par: { duel: 16, team: 16 } };
  // Rows that are not roster characters: how the board shows them and what Challenge does.
  const SPECIAL = {
    tallyman: { kind: "boss", name: "The Tallyman", sprite: "tallyman", encounter: "secretWarrior" },
    sasquatch: { kind: "wild", name: "Sasquatch", sprite: "sasquatch" },
    snail_knight: { kind: "wild", name: "Snail Knight", sprite: "snail-knight" },   // a rare chance meeting (randomEventOnly): no Challenge button
    warden: { kind: "main", name: "Warden", sprite: "warden" },   // your own main: rated, nothing to challenge
  };
  function list() {
    return ROWS.map(([id, wins, battles, note], i) => {
      const rate = battles ? wins / battles : 0;
      return { rank: 0, order: i, id, wins, battles, rate, tier: tierOf(rate), note: note || null, ...(SPECIAL[id] || {}) };
    }).sort((a, b) => b.rate - a.rate || a.order - b.order)
      .map((r, i) => ({ ...r, rank: i + 1 }));
  }
  const top = (n = 15) => list().slice(0, n);
  function board(n = Infinity) {
    return V2_ROWS.map(([id, duel, team, teamFirst, teamSecond], i) => {
      const wins = duel + team, rate = wins / 64;
      return { rank: 0, order: i, id, duel, team, teamFirst, teamSecond, wins, battles: 64, rate, tier: tierOf(rate), ...(SPECIAL[id] || {}) };
    }).sort((a, b) => b.wins - a.wins || b.duel - a.duel || a.order - b.order).map((r, i) => ({ ...r, rank: i + 1 })).slice(0, n);
  }
  // Who opens decides many team battles: how often the rated side won when it moved first, and when it moved second.
  const opening = () => ({ of: V2_ROWS.length * 16, first: V2_ROWS.reduce((n, r) => n + r[3], 0), second: V2_ROWS.reduce((n, r) => n + r[4], 0) });
  return { BANDS, SPECIAL, V2, tierOf, list, top, board, opening };
});
