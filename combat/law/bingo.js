"use strict";
// Bingo Book (Muse, Wave 3 custody; SPEC: muse-wave3 BINGO.md).
// The assassin's ledger: named heads, escrowed bounties, proof-of-work
// claims. Capture pays better than killing — mercy has a price list.
// Pure store + functions; Seeds move via resolution codes the caller
// applies (trial.js precedent). Store is account-safe: account.bingo.
// Fraud marks use the karmic mark shape so the astral audit reads them.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("../account/mint.js"), () => require("../account/imitation.js"));
  else root.ConceptCombatBingo = factory(root.ConceptCombatMint, () => root.ConceptCombatImitation);   // lazy: imitation.js loads later on the page
})(typeof self !== "undefined" ? self : this, function (Mint, Imitation) {
  const BOOK = { fee: 0.10, floor: 5,
    tiers: { defeated: 1.0, submitted: 1.25, captured: 1.5 },
    coldCasePer: 10, coldCaseRate: 0.05 };
  const createStore = () => ({ bounties: {}, collected: [], log: [] });

  // Post: name the head, escrow UP FRONT (no phantom bounties).
  function post(store, { head, poster, amount, battle = 0 }) {
    if (!head || !poster) return { error: "a bounty needs a head and a poster" };
    if (store.bounties[head]) return { error: `${head} is already listed` };
    if (!(amount >= BOOK.floor)) return { error: `no head worth less than ${BOOK.floor} Seeds` };
    store.bounties[head] = { head, poster, amount, postedBattle: battle };
    store.log.push(`${poster} posts ${head} for ${amount} (escrowed).`);
    return { ok: true, escrow: { from: poster, seeds: amount } };
  }

  // Interaction perks S2: A05 Mercy Ledger (+0.05 submitted/rank), A06 Binder's Contract (+0.10 captured/rank),
  // TV5 Fair Dealer (+0.05 submitted and captured). Boosts ride the caller; the BOOK table stays the base.
  function tierMul(result, boosts = {}) {
    let t = BOOK.tiers[result];
    if (t == null) return null;
    const mercy = Math.max(0, boosts.mercy || 0), binder = Math.max(0, boosts.binder || 0), fair = Math.max(0, boosts.fair || 0);
    if (result === "submitted") t += 0.05 * mercy + 0.05 * fair;
    if (result === "captured") t += 0.10 * binder + 0.05 * fair;
    return t;
  }
  // Claim: proof = battle record + head's mark. Tiered mercy gradient;
  // cold cases appreciate +5% per 10 battles. Collected = delisted.
  function claim(store, { head, hunter, proof, battle = 0, boosts = null } = {}) {
    const b = store.bounties[head];
    if (!b) {
      if (store.collected.some((c) => c.head === head))
        return { error: `${head} already collected — no double-claims` };
      return { error: `${head} is not listed` };
    }
    if (head === hunter) {
      const mark = { kind: "fraud", label: `self-bounty on ${head}`, round: battle };
      store.log.push(`${hunter} claimed their own head: FRAUD, marked.`);
      return { error: "self-bounty is fraud", mark };
    }
    // AP-01 (2b): proof is attested shape only — a bare string is refused,
    // the tier lookup is own-key (no constructor/toString inherit), and the
    // battle is the CALLER's (engine) context, never the claimant's.
    // Full record-attestation (battle-ledger verification) waits on wiring.
    if (typeof proof !== "object" || !proof)
      return { error: "proof must be { result } (defeated, submitted, or captured); bare strings are refused" };
    const res = proof.result;
    if (typeof res !== "string" || !Object.hasOwn(BOOK.tiers, res))
      return { error: `proof must be defeated, submitted, or captured (got ${res})` };
    const tier = tierMul(res, boosts || {});
    const age = Math.max(0, battle - b.postedBattle);
    const raw = Math.round(b.amount * tier * (1 + BOOK.coldCaseRate * Math.floor(age / BOOK.coldCasePer)));
    // Hardening (relay-1000): escrow returns whole — the poster's own Seeds,
    // not mint. Only the premium is new money, and it pays through the mint
    // cap. Mint dark (unwired) → the premium is HELD, never paid open.
    const prem = Math.max(0, raw - b.amount);
    const m = Mint && Mint.capped ? Mint.capped("bingo", prem) : { seeds: 0, flag: "mint dark: premium held" };
    const payout = b.amount + m.seeds;
    delete store.bounties[head];
    store.collected.push({ head, hunter, proof, payout, battle });
    store.log.push(`${hunter} collects ${head} (${res}, ${payout}).`);
    return { ok: true, payout: { to: hunter, seeds: payout }, tier: res, mintFlag: m.flag };
  }

  // Retract: poster only; unclaimed escrow returns minus the 10% book fee.
  function retract(store, { head, poster }) {
    const b = store.bounties[head];
    if (!b) return { error: `${head} is not listed` };
    if (b.poster !== poster) return { error: "only the poster retracts" };
    const refund = Math.round(b.amount * (1 - BOOK.fee));
    delete store.bounties[head];
    store.log.push(`${poster} retracts ${head} (fee ${b.amount - refund}).`);
    return { ok: true, refund: { to: poster, seeds: refund } };
  }

  // Arranged-loss collusion: the hunter forfeits the head — bounty voided,
  // escrow back to the poster minus fee — and takes a fraud mark.
  function flagFraud(store, { head, hunter, battle = 0 }) {
    const b = store.bounties[head];
    const mark = { kind: "fraud", label: `arranged loss on ${head} (${hunter})`, round: battle };
    if (b) {
      const refund = Math.round(b.amount * (1 - BOOK.fee));
      delete store.bounties[head];
      store.log.push(`${head} voided for collusion; ${hunter} marked.`);
      return { ok: true, mark, refund: { to: b.poster, seeds: refund } };
    }
    store.log.push(`${hunter} marked for collusion (no live bounty).`);
    return { ok: true, mark };
  }

  const list = (store) => Object.values(store.bounties);

  // What the player's ranks and traits add to the rates. A Fair Dealer copied from someone else counts while it is carried.
  const boostsOf = (account) => ({ mercy: account?.perks?.mercyLedger || 0, binder: account?.perks?.bindersContract || 0,
    fair: (account?.self?.traits || []).some((t) => (t.id || t) === "fairDealer") || Imitation()?.carried(account).includes("fairDealer") ? 1 : 0 });
  const WORDS = { defeated: "beaten", submitted: "persuaded", captured: "sealed" };
  // The three prices a hunter reads, with the same sum claim() pays.
  const pays = (amount, tier) => { const prem = Math.max(0, Math.round(amount * tier) - amount); return amount + (Mint?.capped ? Mint.capped("bingo", prem).seeds : 0); };
  const quote = (amount, boosts = {}) => Object.keys(WORDS).map((r, i) => `${pays(amount, tierMul(r, boosts))}${i ? "" : " Seeds"} ${WORDS[r]}`).join(", ");

  // Turn battle outcomes into claim proofs; a summoned or copied fighter is not its original head. Bosses, the Boss Rush
  // and the secret-warrior fights pay no head (PERKS.md Decision 6). Of two fighters with one head, the better result claims.
  function headsFromBattle(state) {
    const actors = state?.actors || {}, mine = id => actors[id]?.side === "player";
    if (Object.values(actors).some((a) => a.boss) || /^(secretWarrior|bossRush)/.test(state?.encounter || "")) return [];
    return Object.values(actors).filter(a => a.side === "enemy" && !a.clone && !a.summon && !a.mirrorOf && !a.soulOf && (!a.noXp || (a.persuaded && a.leaveReason === "came to terms")) && !a.settledBack)   // leaving by terms still pays the persuaded rate
      .flatMap(a => {
        const captured = a.status?.sealedBeast && mine(a.status.sealedBeast.by);
        const submitted = a.persuaded && mine(a.persuaded.with);
        const defeated = a.defeated && (!a.defeatCreditBy || a.defeatCreditSide === "player");
        const result = captured ? "captured" : submitted ? "submitted" : defeated ? "defeated" : null;
        return result ? [{ head: a.character || a.kind || a.id, result, name: a.name }] : [];
      }).sort((x, y) => BOOK.tiers[y.result] - BOOK.tiers[x.result]);
  }
  // I-02 foe Bingo payouts at settle: for each listed head beaten/persuaded/sealed this battle, claim once.
  // result: sealed → captured, persuaded → submitted, else defeated. Boosts from S2 perks/traits.
  function settleClaims(store, { heads = [], hunter = "player", battle = 0, boosts = null } = {}) {
    const lines = [], paid = [];
    for (const h of heads) {
      if (!h || !h.head || !h.result) continue;
      if (!store.bounties[h.head]) continue;
      const r = claim(store, { head: h.head, hunter, proof: { result: h.result }, battle, boosts });
      if (r.ok) { paid.push(r); lines.push(`Bingo Book: ${h.name || h.head} ${WORDS[h.result]}, ${r.payout.seeds} Seeds.`); }
    }
    return { ok: true, paid, lines };
  }
  return { BOOK, createStore, post, claim, retract, flagFraud, list, tierMul, boostsOf, quote, settleClaims, headsFromBattle };
});
