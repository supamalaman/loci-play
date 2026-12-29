"use strict";
// Kiln crafting (vessel economy build): salvage parts + Seeds firing fees become vessels.
// Deterministic: no fail chance — crafting is a sink, not a gamble. Pure account ledger:
// craft() refuses (naming the shortfall) instead of driving anything negative.
//
//   RULES                     → recipes + batchMax (all provisional; Mala tunes)
//   RECIPES                   → { shard/bead/orb: { parts, fee } }
//   feeFor(account, v) / batchFor(account) → the firing fee and batch size after Kiln Hands (PERKS.md A16)
//   craftable(account, v)     → { max, short } (how many of v the ledger can fire now)
//   craft(account, vessel, n, { flux }) → { ok, account, fluxed } | { ok: false, short }   flux: 1 orgonite waives one firing's fee
//   CAPE / capable(account) / sewCape(account) → 4 feathers + 30 Seeds sew one Feather cape, or mend the worn one you own (loot.js sewFeatherCape)
//   rigAssemblable(account, id) / assembleRig(account, id) → quote or pay for one new rig or a duplicate mend
//   ORGONITE / refinable(account) / refine(account, n) → orgonite: 5 common + 10 Seeds → 1 (codex-orgonite spec §10.1)
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatCrafting = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const RECIPES = {
    shard: { parts: { common: 2 }, fee: 5 },
    bead: { parts: { common: 3, uncommon: 2 }, fee: 15 },
    orb: { parts: { uncommon: 4, rare: 2 }, fee: 50 },
  };
  const RULES = { batchMax: 5, kilnHandsPct: 15 };
  // Orgonite (codex-orgonite spec, slice 1; recipe v2, Mala 2026-10-31): a pure commons outlet. 5 common + 10 Seeds → 1 puck.
  // Spent as flux (waives one firing's fee) or sold at the stall (market.js sellOrgonite). It is not a vessel: the Monster
  // Bank never quotes it and it claims no tier.
  const ORGONITE = { parts: { common: 5 }, fee: 10 };
  // Orgonite charm (ORGONITE.md §10.3): 3 pucks + 10 Seeds → one worn charm. One owned piece, never a stack.
  const CHARM = { orgonite: 3, fee: 10, id: "orgoniteCharm" };
  // Feather cape (loop 1a222d1b1a1): what a fallen bird's feathers are for. The fee stays above the cape's resale (an uncommon
  // sells for 28), so sewing capes to sell never mints Seeds.
  const CAPE = { feathers: 4, fee: 30, id: "featherCape" };
  // Rigs (claude-rigs-spec RG2; R-20261111-27 decision 4): the kiln's second recipe family, by tier prefix.
  // Common tiers fire 3 common parts + 10 Seeds; uncommon 3 common + 2 uncommon + 25; rare (king)
  // 2 uncommon + 2 rare + 60; legendary (era) 4 rare parts + 1 orb vessel + 150 Seeds. Flat fees and one rig
  // at a time: Kiln Hands and batching belong to vessel firing (feeFor/batchFor), not to this table.
  const RIGS = {
    labourer: { parts: { common: 3 }, fee: 10 },
    manager: { parts: { common: 3 }, fee: 10 },
    officer: { parts: { common: 3, uncommon: 2 }, fee: 25 },
    artist: { parts: { common: 3, uncommon: 2 }, fee: 25 },
    king: { parts: { uncommon: 2, rare: 2 }, fee: 60 },
    era: { parts: { rare: 4 }, vessels: { orb: 1 }, fee: 150 },
  };
  // loot.js loads after crafting.js in the page; Node tests require it here. `=> require(` marks it lazy for the
  // engine-parts walk (merge fix, Bulwark IN), the same shape loot.js uses for keeper-perks.
  const lootNode = () => require("./loot.js");
  const LOOT = () => (typeof module === "object" && module.exports) ? lootNode()
    : (typeof self !== "undefined" ? self : globalThis).ConceptCombatLoot;
  const partsOf = (a) => a?.parts || {};
  const vesselsOf = (a) => a?.vessels || { shard: 0, bead: 0, orb: 0 };
  // Kiln Hands (A16): 15% off a vessel's fee per rank, rounded down, never under 1 Seed; rank 2 fires 6 at once. Orgonite keeps its own fee and batch.
  const kilnRank = (a) => Math.max(0, Math.min(2, Math.floor(a?.perks?.kilnHands) || 0));
  const feeFor = (a, vessel) => Math.max(1, Math.floor(RECIPES[vessel].fee * (100 - RULES.kilnHandsPct * kilnRank(a)) / 100));
  const batchFor = (a) => RULES.batchMax + (kilnRank(a) >= 2 ? 1 : 0);
  function craftable(account, vessel, { flux = false } = {}) {
    const r = RECIPES[vessel];
    if (!r) return { max: 0, short: "no such recipe" };
    const p = partsOf(account), seeds = account?.seeds || 0, pucks = flux ? Math.max(0, account?.orgonite || 0) : 0;
    let max = pucks + Math.floor(seeds / feeFor(account, vessel));   // with Flux, each puck pays one firing's fee
    for (const [t, q] of Object.entries(r.parts)) max = Math.min(max, Math.floor((p[t] || 0) / q));
    max = Math.max(0, Math.min(batchFor(account), max));
    if (max > 0) return { max, short: null };
    const shortPart = Object.entries(r.parts).find(([t, q]) => (p[t] || 0) < q);
    return { max: 0, short: shortPart ? `parts:${shortPart[0]}` : "seeds" };
  }
  function craft(account, vessel, n = 1, { flux = false } = {}) {
    const r = RECIPES[vessel];
    if (!r) return { ok: false, short: "no such recipe" };
    n = Math.max(1, Math.min(batchFor(account), Math.floor(n) || 1));
    const fluxed = flux ? Math.min(n, Math.max(0, account?.orgonite || 0)) : 0;   // each puck waives one firing's fee, never more
    const fee = feeFor(account, vessel) * (n - fluxed), p = partsOf(account);
    const shortPart = Object.entries(r.parts).find(([t, q]) => (p[t] || 0) < q * n);
    if (shortPart) return { ok: false, short: `parts:${shortPart[0]}` };
    if ((account?.seeds || 0) < fee) return { ok: false, short: "seeds" };
    const parts = { ...p }, vessels = { ...vesselsOf(account) };
    for (const [t, q] of Object.entries(r.parts)) parts[t] -= q * n;
    vessels[vessel] = (vessels[vessel] || 0) + n;
    const m = account?.market && typeof account.market === "object" ? account.market : {};
    const out = { ...account, seeds: account.seeds - fee, parts, vessels, market: { ...m, fired: Math.max(0, Math.floor(m.fired) || 0) + n } };   // Seed Bank SB3: the Kiln Venture counts each vessel fired (market.js keeps the field)
    out.deeds = { ...(account.deeds || {}), crafted: (account.deeds?.crafted || 0) + n };   // the deed Kiln Hands asks for; only the kiln board calls craft()
    if (fluxed) out.orgonite = (account.orgonite || 0) - fluxed;
    return { ok: true, account: out, fluxed };
  }
  function refinable(account) {
    const p = partsOf(account);
    const max = Math.max(0, Math.min(RULES.batchMax, Math.floor((p.common || 0) / ORGONITE.parts.common), Math.floor((account?.seeds || 0) / ORGONITE.fee)));
    return max > 0 ? { max, short: null } : { max: 0, short: (p.common || 0) < ORGONITE.parts.common ? "parts:common" : "seeds" };
  }
  function refine(account, n = 1) {
    n = Math.max(1, Math.min(RULES.batchMax, Math.floor(n) || 1));
    const p = partsOf(account), need = ORGONITE.parts.common * n, fee = ORGONITE.fee * n;
    if ((p.common || 0) < need) return { ok: false, short: "parts:common" };
    if ((account?.seeds || 0) < fee) return { ok: false, short: "seeds" };
    return { ok: true, n, account: { ...account, seeds: account.seeds - fee, parts: { ...p, common: p.common - need }, orgonite: (account.orgonite || 0) + n } };
  }
  function charmable(account) {
    if ((account?.gear?.owned || []).includes(CHARM.id)) return { max: 0, short: "owned" };
    if ((account?.orgonite || 0) < CHARM.orgonite) return { max: 0, short: "orgonite" };
    if ((account?.seeds || 0) < CHARM.fee) return { max: 0, short: "seeds" };
    return { max: 1, short: null };
  }
  function castCharm(account) {
    const got = charmable(account);
    if (!got.max) return { ok: false, short: got.short };
    return { ok: true, account: { ...account, seeds: account.seeds - CHARM.fee, orgonite: account.orgonite - CHARM.orgonite } };
  }
  function capable(account) {
    if ((account?.feathers || 0) < CAPE.feathers) return { max: 0, short: "feathers" };
    if ((account?.seeds || 0) < CAPE.fee) return { max: 0, short: "seeds" };
    return { max: 1, short: null };
  }
  function sewCape(account) {
    const got = capable(account);
    if (!got.max) return { ok: false, short: got.short };
    return { ok: true, account: { ...account, seeds: account.seeds - CAPE.fee, feathers: account.feathers - CAPE.feathers } };
  }
  // Validate against the actual catalog as well as the tier. Another kind of gear may share a prefix.
  const rigTier = (id) => {
    if (typeof id !== "string" || LOOT().data.equipment[id]?.kind !== "rig") return null;
    const tier = id.split("-")[0];
    return Object.hasOwn(RIGS, tier) ? tier : null;
  };
  // One quote for both the kiln and the purchase. As with a feather cape, a displayed piece stays frozen.
  function rigAssemblable(account, id) {
    const tier = rigTier(id);
    if (!tier) return { max: 0, short: "no such rig", reason: "Unknown gear. Choose a rig from the kiln." };
    const loot = LOOT(), owned = account?.gear?.owned?.includes(id);
    const top = owned ? loot.maxDurability(id, account) : 0;
    const mend = !!owned && (account.gear.durability?.[id] ?? top) < top;
    if (loot.enshrined(account, id)) return { max: 0, mend, short: "inMuseum", reason: "Take this rig back from the Museum first." };
    if (owned && !mend) return { max: 0, short: "owned", reason: "Already owned at full repair." };
    const r = RIGS[tier], p = partsOf(account), v = vesselsOf(account);
    for (const [k, q] of Object.entries(r.parts)) {
      const missing = q - (p[k] || 0);
      if (missing > 0) return { max: 0, mend, short: `parts:${k}`, reason: `Needs ${missing} more ${k} part${missing === 1 ? "" : "s"}.` };
    }
    for (const [k, q] of Object.entries(r.vessels || {})) {
      if ((v[k] || 0) < q) return { max: 0, mend, short: `vessels:${k}`, reason: `Needs ${q} ${k} vessel.` };
    }
    const missing = r.fee - (account?.seeds || 0);
    if (missing > 0) return { max: 0, mend, short: "seeds", reason: `Needs ${missing} more Seed${missing === 1 ? "" : "s"}.` };
    return { max: 1, short: null, tier, recipe: r, mend };
  }
  function assembleRig(account, id) {
    const got = rigAssemblable(account, id);
    if (!got.max) return { ok: false, account, short: got.short, reason: got.reason };
    const g = LOOT().grantGear(account, id);
    if (!g.ok) return g;
    // A battle can refund an unusable duplicate above the kiln fee. Never turn that refund into a purchase.
    if (g.converted != null) return { ok: false, short: "owned", reason: "This rig cannot be mended.", account };
    const r = got.recipe, parts = { ...partsOf(g.account) }, vessels = { ...vesselsOf(g.account) };
    for (const [k, q] of Object.entries(r.parts)) parts[k] -= q;
    for (const [k, q] of Object.entries(r.vessels || {})) vessels[k] -= q;
    return { ok: true, account: { ...g.account, seeds: g.account.seeds - r.fee, parts, vessels }, tier: got.tier, recipe: r, granted: g };
  }
  return { RULES, RECIPES, ORGONITE, CHARM, CAPE, RIGS, capable, sewCape, feeFor, batchFor, craftable, craft, refinable, refine, charmable, castCharm, rigTier, rigAssemblable, assembleRig };
});
