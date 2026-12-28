"use strict";
// Mint (W4.1 build): every Seed traced to its faucet, every new faucet
// capped. Battles are the only tap (Hall is battles-adjacent); single
// player means every Seed is minted, none move — so each new source pays
// under the mint cap and the mint has a work ethic (no pay for idling).
//   SOURCES                        → the six verified live faucets + new-faucet slots
//   PER_SOURCE                     → per-source per-battle cap (55: each ≤ battle pace)
//   OWN_CAP                        → a source whose ruled rates pass 55 has its own
//   NEW_COMBINED_MUL               → all new faucets combined ≤ 2× battle pace
//   pace(seedRules)                → typical battle income (victory + 2 enemies)
//   capped(source, amount)         → amount held under the cap (unknown sources: 0 + flag)
//   audit(seedRules, minted)       → { pace, newTotal, ok, flags } over one battle's mint
//   legendaryPace(seedRules)        → battles for a 400-Seed legendary at typical income
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatMint = factory();
})(typeof self !== "undefined" ? self : this, function () {
  // The six verified live faucets (SEEDS.md §ALL sources): uncapped —
  // they ARE the baseline everything new is priced under.
  const SOURCES = ["battlePay", "bossBonus", "conversions", "manualSell", "hall", "royalTribute"];
  // New-faucet slots: capped each and combined. Reserved names mint nothing
  // until their wave lands (unknown sources pay 0 — the mint has a work ethic).
  const NEW_SOURCES = ["board", "bingo", "ante", "ladder", "busking", "tutor", "stall", "scenario", "bank", "museum"];   // stall: vessel/catch/order income (ruling 8); scenario: random-battle bonuses (R-20261103-03 D8); museum: patrons (R-20261227-15); bank: Seed Bank interest, dividend, venture profit (R-20261201-49, account/bank.js)
  const PER_SOURCE = 55;
  const OWN_CAP = { museum: 144 };   // a full Museum: 12 plinths of 8, half as much again with Curator. Mala set the rate for a piece (R-20261227-15), so the 55 must not shave it
  const NEW_COMBINED_MUL = 2;
  function pace(seedRules) {
    return seedRules.victory + 2 * seedRules.perEnemy;   // a typical win: the victory purse + two enemies
  }
  function capped(source, amount) {
    if (!NEW_SOURCES.includes(source)) return { seeds: 0, flag: `unknown faucet ${source}: pays nothing` };
    if (!(amount > 0)) return { seeds: 0, flag: null };
    const cap = OWN_CAP[source] || PER_SOURCE;
    if (amount > cap) return { seeds: cap, flag: `${source} ${amount} over the ${cap} mint cap` };
    return { seeds: amount, flag: null };
  }
  function audit(seedRules, minted) {
    const p = pace(seedRules), flags = [];
    let newTotal = 0;
    for (const [source, amount] of Object.entries(minted || {})) {
      if (SOURCES.includes(source)) continue;   // the baseline audits itself (sim reproduces the formula)
      const r = capped(source, amount);
      newTotal += r.seeds;
      if (r.flag) flags.push(r.flag);
    }
    if (newTotal > NEW_COMBINED_MUL * p) flags.push(`new faucets ${newTotal} over ${NEW_COMBINED_MUL}× battle pace (${p})`);
    return { pace: p, newTotal, ok: !flags.length, flags };
  }
  function legendaryPace(seedRules) {
    return 400 / pace(seedRules);   // a 400-Seed legendary at typical income (the grind is REAL but finite)
  }
  return { SOURCES, NEW_SOURCES, PER_SOURCE, OWN_CAP, NEW_COMBINED_MUL, pace, capped, audit, legendaryPace };
});
