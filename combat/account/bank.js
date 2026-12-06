"use strict";
// The Seed Bank, SB1: the bank day, savings and the daily dividend (Crossjack BD, 2026-12-05; spec
// ~/loci-orbit/ready-to-review/claude-seed-bank-spec/specs/SEED-BANK.md; Mala R-20261201-49 "Bank is the new source",
// R-20261202-38 each battle is a day, R-20261205-58 bank standing is its own 0-4 tier).
// The Monster Bank in the Ledger House keeps your savings and pays a dividend. A bank day turns at battle settle, beside
// the market day (ui.js, after tickMarket), on real battles of 3 rounds or more; test battles never reach it.
// Every Seed the bank creates goes through the mint as "bank" (mint.js NEW_SOURCES), and the bank clamps itself: one
// bank day pays at most 55 in all; the rest waits in `pending` (at most 55) and is paid first the next bank day.
// Deposited and withdrawn Seeds are the player's own and are never minted.
//
//   RULES                          → tunables (rates, caps, standing)
//   bankOf(account)                → the normalized bank { savings, pending, standing, savedDays, day, ventures, loan }
//   normalizeBank(raw)             → a bank from any saved value (an old save has none: an empty bank)
//   deposit(account, n)            → { ok, account, moved, line } | { ok: false, reason } (Seeds → savings, balance cap 1,000)
//   withdraw(account, n)           → { ok, account, moved, line } | { ok: false, reason } (savings → Seeds, free)
//   savingsInterest(savings)       → 2% rounded down, at most 10, never past the balance cap
//   dividendOf(bank)               → 2 × standing + 1 per running venture, at most 10
//   clampDay(pending, wanted)      → { fromPending, paid: [..], over, pending, lost }: the 55-a-day clamp
//   settleBankDay(account, { rounds, test }) → { account, lines, minted }: the settle step ui.js calls
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./mint.js"));
  else root.ConceptCombatBank = factory(root.ConceptCombatMint);
})(typeof self !== "undefined" ? self : this, function (Mint) {
  const RULES = {
    savingsRate: 0.02,        // 2% of the balance a bank day
    interestCap: 10,          // reached at 500 saved
    balanceCap: 1000,         // savings are a cushion, not a vault that grows forever
    dividendPerStanding: 2,
    dividendPerVenture: 1,
    dividendCap: 10,
    dayCap: 55,               // the bank's own clamp: all it mints in one bank day
    pendingCap: 55,           // one day's worth waits; anything past it is not paid
    minRounds: 3,             // a battle that ends before round 3 does not turn the bank day (no farming quick losses)
    standingMax: 4,
    savedDaysPerStanding: 10, // +1 standing for every 10 bank days with at least savedMin in savings
    savedMin: 100,
  };
  const int = (v) => Math.max(0, Math.floor(Number(v) || 0));
  function normalizeBank(raw) {
    const b = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    return {
      savings: Math.min(RULES.balanceCap, int(b.savings)),
      pending: Math.min(RULES.pendingCap, int(b.pending)),
      standing: Math.min(RULES.standingMax, int(b.standing)),
      savedDays: int(b.savedDays),
      day: int(b.day),
      ventures: Array.isArray(b.ventures) ? b.ventures.filter((v) => v && typeof v === "object").map((v) => ({ ...v })) : [],   // SB3 opens them; the dividend counts them
      loan: b.loan && typeof b.loan === "object" ? { ...b.loan } : null,   // SB2 writes the terms
    };
  }
  const bankOf = (a) => normalizeBank(a && a.bank);
  function deposit(a, n) {
    const b = bankOf(a), want = int(n), seeds = int(a && a.seeds), room = RULES.balanceCap - b.savings;
    if (!want) return { ok: false, reason: "Deposit how much?" };
    if (!seeds) return { ok: false, reason: "You have no Seeds to deposit." };
    if (room <= 0) return { ok: false, reason: `Your savings are full (${RULES.balanceCap}).` };
    const moved = Math.min(want, seeds, room);
    return { ok: true, moved, account: { ...a, seeds: seeds - moved, bank: { ...b, savings: b.savings + moved } }, line: `Deposited ${moved} Seeds: ${b.savings + moved} in savings.` };
  }
  function withdraw(a, n) {
    const b = bankOf(a), want = int(n);
    if (!want) return { ok: false, reason: "Withdraw how much?" };
    if (!b.savings) return { ok: false, reason: "Your savings are empty." };
    const moved = Math.min(want, b.savings);
    return { ok: true, moved, account: { ...a, seeds: int(a && a.seeds) + moved, bank: { ...b, savings: b.savings - moved } }, line: `Withdrew ${moved} Seeds: ${b.savings - moved} in savings.` };
  }
  const savingsInterest = (savings) => Math.max(0, Math.min(RULES.interestCap, Math.floor(int(savings) * RULES.savingsRate), RULES.balanceCap - int(savings)));
  const dividendOf = (b) => Math.min(RULES.dividendCap, RULES.dividendPerStanding * int(b.standing) + RULES.dividendPerVenture * (b.ventures || []).length);
  // The 55-a-day clamp: yesterday's pending is paid first, then each wanted amount in order while the day has room;
  // what does not fit waits in pending (at most 55) and the rest is lost.
  function clampDay(pending, wanted) {
    let room = RULES.dayCap;
    const fromPending = Math.min(int(pending), room); room -= fromPending;
    let over = int(pending) - fromPending;
    const paid = (wanted || []).map((w) => { const n = int(w), p = Math.min(n, room); room -= p; over += n - p; return p; });
    const next = Math.min(RULES.pendingCap, over);
    return { fromPending, paid, over, pending: next, lost: over - next };
  }
  function mint(n, flags) {   // every Seed the bank creates goes through the mint as "bank"
    const r = Mint.capped("bank", n);
    if (r.flag) flags.push(r.flag);
    return r.seeds;
  }
  function settleBankDay(a, { rounds = 0, test = false } = {}) {
    if (test || int(rounds) < RULES.minRounds) return { account: a, lines: [], minted: 0 };
    const b = bankOf(a), lines = [], flags = [];
    const interest = savingsInterest(b.savings), dividend = dividendOf(b);
    const day = clampDay(b.pending, [interest, dividend]);
    const fromPending = mint(day.fromPending, flags), paidInterest = mint(day.paid[0], flags), paidDividend = mint(day.paid[1], flags);
    const savings = b.savings + paidInterest;
    let { standing, savedDays } = b;
    if (savings >= RULES.savedMin) savedDays += 1;
    let rose = false;
    if (savedDays >= RULES.savedDaysPerStanding) { savedDays = 0; if (standing < RULES.standingMax) { standing += 1; rose = true; } }
    if (fromPending) lines.push(`The Bank pays what it held: +${fromPending}.`);
    if (paidInterest) lines.push(`The Bank: +${paidInterest} interest on your savings.${paidInterest === RULES.interestCap ? ` (the bank pays at most ${RULES.interestCap} a day)` : ""}`);
    if (paidDividend) lines.push(`The Bank's dividend: +${paidDividend} (standing ${b.standing}).`);
    if (day.pending) lines.push(`The bank holds ${day.pending} for tomorrow (at most ${RULES.pendingCap}).`);
    if (day.lost) lines.push(`The bank's vault is full: ${day.lost} more was not paid.`);
    if (rose) lines.push(`Your standing at the Bank rises to ${standing}.`);
    for (const f of flags) lines.push(`Mint: ${f}.`);
    const bank = { ...b, savings, pending: day.pending, standing, savedDays, day: b.day + 1 };
    return { account: { ...a, seeds: int(a.seeds) + fromPending + paidDividend, bank }, lines, minted: fromPending + paidInterest + paidDividend };
  }
  return { RULES, bankOf, normalizeBank, deposit, withdraw, savingsInterest, dividendOf, clampDay, settleBankDay };
});
