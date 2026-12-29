"use strict";
// Skill trees (claude-skill-trees-spec ST1, ST2; Mala, R-20261205-102): each tree has its own XP, level and points, and its points buy only its
// own skills. Account points (account.perkPoints, one per account level) buy in any general tree, on top (R-20261224-42). Pure: every function
// takes an account and returns a new one. The screen is skills-ui.js.
//
// A skill's rank is account.perks[id], the rank every perk reader already uses, and each purchase goes on account.perkStack, so jail and the
// account's own level loss (stripLevels) take a skill as they take a perk. A tree never loses XP or levels. Its state is account.trees[treeId]:
//   { xp, points, paid: { skillId: [the tree points each rank cost, oldest rank first] } }     what is left of a rank's price, account points paid
// and account.treeRespecAt is the battle count at the last respec, of any tree.
//
//   treesFor(extra)                   → { id: tree }, every perk line in one general tree
//   migrate(account)                  → the account with its trees (the same object when it has them)
//   levelOf / pointsOf / rankOf       → reads
//   addXp(account, treeId, xp)        → { account, levels }
//   grow(account, { treeId: xp })     → the account, each tree paid its own XP
//   growByDeeds(account, { deed: n }) → the account, each tree paid for its own deeds (account.js noteDeed, noteDeeds)
//   gains(before, after)              → the lines that say what the trees earned between two accounts
//   tierOpen(account, tree, skill)    → may this tree's points buy it? Account points ask for no tier: they were earned when perks had none
//   price(account, treeId, id, opts)  → { tree, account }: the tree's own points pay first, account points the rest
//   refusal(account, treeId, id, opts)→ why it can't be bought now, or null
//   buy(account, treeId, id, opts)    → { account } | { error }     opts: { choice, when } as spendPerk
//   respec(account, treeId)           → { account, tree, accountPoints, elsewhere } | { error }     each point goes back where it came from
// A skill can move to another tree in a later version. What its old tree paid stays on that tree's record, and `elsewhere`, { treeId: points },
// is what a respec of its new tree gives back to it.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./skill-trees-data.js"), () => require("./account.js"));
  else root.ConceptCombatSkillTrees = factory(root.ConceptCombatSkillTreesData, () => root.ConceptCombatAccount);
})(typeof self !== "undefined" ? self : this, function (Data, Account) {
  const R = Data.rules, nat = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0), menu = () => Account().rules.perkMenu;
  const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);

  function treesFor(extra = {}) {
    const placed = new Set(), out = {};
    const line = (id, tier) => { const m = menu()[id]; placed.add(id);
      return { id, perk: true, name: m.name, shape: m.cost > 1 || m.requiresLevel ? "hub" : "skill", kind: "passive", tier, requires: { skills: [], ...(m.requiresDeed ? { deed: m.requiresDeed } : {}) }, cost: m.cost || 1, cap: m.cap, text: m.text, ...(m.choice ? { choice: m.choice } : {}) }; };
    for (const [id, t] of Object.entries({ ...Data.trees, ...extra })) {
      const perks = Object.entries(t.perks || {}).flatMap(([tier, ids]) => ids.filter((x) => menu()[x]).map((x) => line(x, tier)));
      const own = (t.skills || []).filter((k) => k.effect).map((k) => ({ shape: "skill", kind: "passive", tier: "novice", cost: 1, cap: 1, ...k, requires: { skills: [], ...k.requires } }));
      out[id] = { id, name: t.name, kind: t.kind, track: t.track, deeds: t.deeds, tiers: { ...R.tiers, ...t.tiers }, skills: [...perks, ...own] };
    }
    out[R.homeless].skills.push(...Object.keys(menu()).filter((x) => !placed.has(x)).map((x) => line(x, "novice")));
    return out;
  }

  const stateOf = (account, id) => { const t = account?.trees?.[id]; return { xp: nat(t?.xp), points: nat(t?.points), paid: isObj(t?.paid) ? t.paid : {} }; };
  const withState = (account, id, t) => ({ ...account, trees: { ...account.trees, [id]: t } });
  const levelFor = (xp) => 1 + Math.floor(xp / R.xpPerLevel);
  const levelOf = (account, id) => levelFor(stateOf(account, id).xp);
  const pointsOf = (account, id) => stateOf(account, id).points;
  const accountPoints = (account) => nat(account?.perkPoints);
  const rankOf = (account, id) => nat(account?.perks?.[id]);
  // The tree points in each rank owned. Jail can take a rank without telling the tree, so what it says of ranks no longer owned is not read.
  const paidOf = (account, treeId, id) => { const p = stateOf(account, treeId).paid[id]; return Array.from({ length: rankOf(account, id) }, (_, i) => nat(Array.isArray(p) ? p[i] : 0)); };

  // The trees, besides this one, that paid for a rank of this skill while it stood in them.
  const paidElsewhere = (account, treeId, id) => Object.keys(account.trees || {}).filter((x) => x !== treeId && stateOf(account, x).paid[id]);

  function migrate(account) {
    if (isObj(account.trees) && Object.keys(Data.trees).every((id) => isObj(account.trees[id]))) return account;
    const trees = { ...(isObj(account.trees) ? account.trees : {}) };
    for (const id of Object.keys(Data.trees)) trees[id] = stateOf(account, id);
    return { ...account, trees };
  }

  function addXp(account, id, xp) {
    const t = stateOf(account, id), next = t.xp + nat(xp), levels = levelFor(next) - levelFor(t.xp);
    return { account: withState(account, id, { ...t, xp: next, points: t.points + levels }), levels };
  }

  const grow = (account, xp) => Object.entries(xp).reduce((a, [id, n]) => (nat(n) ? addXp(a, id, n).account : a), account);
  const growByDeeds = (account, done) => grow(account, Object.fromEntries(Object.entries(Data.trees).map(([id, t]) => [id, (t.deeds || []).reduce((n, d) => n + Math.min(R.deedCap, Math.max(0, done[d] || 0)) * R.deedXp, 0)])));
  function gains(before, after) {
    const rows = Object.entries(Data.trees).map(([id, t]) => ({ name: t.name, xp: stateOf(after, id).xp - stateOf(before, id).xp, level: levelOf(after, id), up: levelOf(after, id) - levelOf(before, id) })).filter((r) => r.xp > 0);
    return [...(rows.length ? [`Skill trees: ${rows.map((r) => `+${r.xp} ${r.name} XP`).join(", ")}.`] : []), ...rows.filter((r) => r.up > 0).map((r) => `${r.name} tree level ${r.level}: +${r.up} ${r.name} point${r.up === 1 ? "" : "s"}`)];
  }

  const skillOf = (tree, id) => tree?.skills.find((x) => x.id === id);
  const tierOpen = (account, tree, k) => levelOf(account, tree.id) >= tree.tiers[k.tier];

  function price(account, treeId, id, { trees = treesFor() } = {}) {
    const tree = trees[treeId], k = skillOf(tree, id), own = tierOpen(account, tree, k) ? Math.min(pointsOf(account, treeId), k.cost) : 0;
    return { tree: own, account: k.cost - own };
  }

  function refusal(account, treeId, id, { trees = treesFor() } = {}) {
    const tree = trees[treeId], k = skillOf(tree, id);
    if (!k) return "No such skill in this tree.";
    if (rankOf(account, id) >= k.cap) return `${k.name} is capped.`;
    const general = tree.kind === "general", need = Math.max(k.requires.level || 1, general ? 1 : tree.tiers[k.tier]);
    if (levelOf(account, treeId) < need) return `${k.name} needs ${tree.name} level ${need}.`;
    const missing = k.requires.skills.filter((x) => !rankOf(account, x)).map((x) => skillOf(tree, x)?.name || x);
    if (missing.length) return `${k.name} needs ${missing.join(" and ")}.`;
    const lock = k.perk && menu()[id].requiresLevel;   // the account's own level, as spendPerk asks
    if (lock && (account.level || 1) < lock) return `${k.name} unlocks at level ${lock}.`;
    const deed = k.requires.deed, gate = k.perk ? Account().deedGate(account, id) : deed && nat(account.deeds?.[deed.id]) < deed.n ? { need: deed.n, text: deed.text || deed.id, have: nat(account.deeds?.[deed.id]) } : null;
    if (gate) return `Needs ${gate.need} ${gate.text} (you have ${gate.have}).`;
    if (k.choice === "mantle" && !Account().earlyMantles(account).length) return "Every mantle you can open early is already open.";
    if (k.choice === "summon" && Account().unlocksUpTo(account, account.level || 1).length >= account.order.length) return "Every summon is already yours.";
    const due = price(account, treeId, id, { trees }).account, points = (n) => `point${n === 1 ? "" : "s"}`;
    if (due > (general ? accountPoints(account) : 0)) {
      const closed = general && !tierOpen(account, tree, k) && pointsOf(account, treeId) > 0;
      return `${k.name} costs ${k.cost} ${general ? points(k.cost) : `${tree.name} ${points(k.cost)}`}.${closed ? ` ${tree.name} points can pay from ${tree.name} level ${tree.tiers[k.tier]}.` : ""}`;
    }
    return null;
  }

  function buy(account, treeId, id, opts = {}) {
    const { trees = treesFor(), when = null, choice = null } = opts, no = refusal(account, treeId, id, { trees });
    if (no) return { error: no };
    const k = skillOf(trees[treeId], id), t = stateOf(account, treeId), due = price(account, treeId, id, { trees });
    let next;
    if (k.perk) {   // spendPerk keeps what a perk does today (the seat's pick, the chit); it is handed the price, and the right purses pay below
      const r = Account().spendPerk({ ...account, perkPoints: k.cost }, id, when, choice);
      if (r.error) return r;
      next = r.account;
    } else next = { ...account, perks: { ...account.perks, [id]: rankOf(account, id) + 1 }, perkStack: [...(account.perkStack || []), id] };
    // A rank jail took is no longer paid for by the tree the skill used to stand in, so the new rank must not find that payment again.
    for (const x of paidElsewhere(account, treeId, id)) { const s = stateOf(next, x); next = withState(next, x, { ...s, paid: { ...s.paid, [id]: paidOf(account, x, id) } }); }
    return { account: withState({ ...next, perkPoints: accountPoints(account) - due.account }, treeId,
      { ...t, points: t.points - due.tree, paid: { ...t.paid, [id]: [...paidOf(account, treeId, id), due.tree] } }) };
  }

  // Take `n` ranks of a skill away: the newest purchases of it leave the stack, and a seat's pick goes with its last rank (as stripLevels does).
  function without(account, id, n) {
    const perks = { ...account.perks, [id]: Math.max(0, rankOf(account, id) - n) }, perkStack = [...(account.perkStack || [])];
    for (let i = 0; i < n; i++) { const at = perkStack.lastIndexOf(id); if (at >= 0) perkStack.splice(at, 1); }
    const retained = id === "earlyMantle" && !perks[id] ? Account().clearEarlyMantle(account) : account;
    const next = { ...retained, perks, perkStack, ...(id === "paragonsSeat" && !perks[id] ? { seatPick: undefined } : {}) };
    return { ...next, unlocked: Account().unlocksUpTo(next, next.level || 1) };
  }

  // What a rank cost: today's price, unless it was bought before the price changed (the perk log has the time).
  function oldPrice(account, k) {
    const was = Data.repriced[k.id], last = was && [...(account.perkLog || [])].reverse().find((e) => e.kind === "spend" && e.line === k.id);
    return last && Date.parse(last.t) < Date.parse(was.until) ? was.cost : k.cost;
  }

  function respec(account, treeId, { trees = treesFor() } = {}) {   // one tree, once a town cycle: the bonds' clock, a battle fought (bonds/ledger.js)
    const tree = trees[treeId], t = stateOf(account, treeId);
    if (!tree) return { error: "No such tree." };
    if (account.treeRespecAt != null && nat(account.battles) <= account.treeRespecAt) return { error: "You already took back a tree this cycle. Ask again after your next battle." };
    let next = account, back = 0, due = 0; const elsewhere = {}, here = new Set(tree.skills.map((k) => k.id));
    const paid = Object.fromEntries(Object.entries(t.paid).filter(([id]) => !here.has(id)));   // a skill that has moved away keeps its record
    for (const k of tree.skills) {
      const mine = paidOf(account, treeId, k.id), own = mine.reduce((n, x) => n + x, 0); if (!mine.length) continue;
      if (Data.kept[k.id]) { paid[k.id] = mine; continue; }
      let others = 0;
      for (const x of paidElsewhere(account, treeId, k.id)) {
        const n = paidOf(account, x, k.id).reduce((m, p) => m + p, 0), s = stateOf(next, x), { [k.id]: _, ...left } = s.paid;
        next = withState(next, x, { ...s, points: s.points + n, paid: left }); others += n; if (n) elsewhere[x] = (elsewhere[x] || 0) + n;
      }
      next = without(next, k.id, mine.length); back += own; due += mine.length * oldPrice(account, k) - own - others;
    }
    if (!back && !due && !Object.keys(elsewhere).length) return { error: `${tree.name} has nothing to refund.` };
    next = withState({ ...next, perkPoints: accountPoints(account) + due, treeRespecAt: nat(account.battles) }, treeId, { ...t, points: t.points + back, paid });
    return { account: next, tree: back, accountPoints: due, elsewhere };
  }

  return { rules: R, treesFor, migrate, kept: Data.kept, levelOf, pointsOf, accountPoints, rankOf, tierOpen, addXp, grow, growByDeeds, gains, price, refusal, buy, respec };
});
