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
//   settleBankDay(account, { rounds, test, payout }) → { account, lines, minted, patrons }: the settle step ui.js calls
// SB2 loans (Cuddy BD, 2026-12-05; spec 2b, T7-T11; ruling 9 of 2026-10-26, lodged vessels lower the loan interest):
//   account.debt owns what is owed; bank.loan holds only the terms { principal, rate, dueDay, lodged, overdue }.
//   loanCap(bank)                  → 100 + 50 × standing
//   loanRate(lodged)               → 5% less 1 point per lodged vessel, at least 2%
//   takeLoan(account, n)           → { ok, account, line } | { ok: false, reason } (one obligation at a time)
//   lodgeVessel(account, kind)     → { ok, account, line } | { ok: false, reason } (a vessel from the purse to the loan)
//   repayLoan(account, n)          → { ok, account, paid, line } | { ok: false, reason } (lowers account.debt; in full
//                                    on time: lodged vessels home, standing +1)
//   foldDebt(account, seeds)       → { account, line }: in-battle debt carried home (vows/debt.js finishOwed) joins the loan
// Credit at the Lab and the Hall (interaction perks S3b, I-04 (b)): plain debt in account.debt, never a loan, so it has no
// interest, no due day and no say in bank standing; claimStipend (vows/debt.js) or repayLoan clears it.
//   CREDIT                         → { short, pct, pctPerRank, stopAt }: how far short, the markup in percent, when it stops
//   credit(account, price)         → { ok, account, owed, short } | { ok: false, reason } (pays the price; a shortfall joins the debt)
//   creditText(account)            → the line both counters show
// SB3 ventures (Cuddy BD, 2026-12-05; spec 2c, T12-T14): a stake locked 5 bank days that pays by what you do meanwhile.
//   (inside) VENTURES: kiln / board / stall, each venture's rate and cap; ventureCount(account, kind): the running count it
//   reads now (market.fired, board.done, market.soldTotal + market.daySales); the window is that count less the count at open
//   openVenture(account, kind, n)  → { ok, account, line } | { ok: false, reason } (stake 50-300, one per kind)
// SB4 the Bank block (Fiddlehead Super Fast BD, 2026-12-19; T15, T16): ui.js draws these and does no sums of its own.
//   bankView(account)              → every number and sentence the block shows, read from the rules above
// The Museum pays you (R-20261204-11, R-20261227-15): patrons come to see the pieces on your plinths. It rides the bank day
// because that turns once a battle, but it is its own mint ("museum"): outside the 55 a day, and no creditor takes a share.
//   PATRONS                        → Seeds a piece pays by the rarity it was born with (Mala, R-20261204-15)
//   patronPay(account)             → Seeds one bank day pays for what is on the plinths now (Curator: half as much again)
//   patronLine(account)            → the Museum page's sentence about it
//   meetBank(account)              → the account with the first-visit card put away (bank.taught)
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./mint.js"), require("./items-data.js"));
  else root.ConceptCombatBank = factory(root.ConceptCombatMint, root.ConceptCombatItems);
})(typeof self !== "undefined" ? self : this, function (Mint, Items) {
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
    loanBase: 100,            // SB2: the loan cap is loanBase + loanPerStanding × standing (100 to 300)
    loanPerStanding: 50,
    loanRate: 0.05,           // simple interest on the principal each bank day, until the due day and never after
    loanFloor: 0.02,          // each lodged vessel takes a point off, to this floor
    vesselPoint: 0.01,
    loanDays: 10,             // due in 10 bank days
    garnishShare: 0.2,        // overdue: 20% of each battle's payout ...
    garnishMin: 5,            // ... at least 5, or the whole payout when it is smaller
  };
  const PATRONS = { common: 1, uncommon: 2, rare: 4, legendary: 8 };
  const VESSELS = ["shard", "bead", "orb"];
  const CREDIT = { short: 150, pct: 150, pctPerRank: 15, stopAt: 300 };
  const VENTURES = {
    kiln: { name: "Kiln Venture", per: 0.1, cap: 1.5 },     // 1 + 0.1 per vessel fired at the Kiln in the window
    board: { name: "Board Venture", per: 0.15, cap: 1.6 },  // 1 + 0.15 per Board contract completed in the window
    stall: { name: "Stall Venture", per: 1 / 400, cap: 1.5 }, // 1 + stall sales in the window / 400
  };
  const VENTURE = { stakeMin: 50, stakeMax: 300, days: 5, idle: 0.95 };
  const int = (v) => Math.max(0, Math.floor(Number(v) || 0));
  function normalizeBank(raw) {
    const b = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    return {
      savings: Math.min(RULES.balanceCap, int(b.savings)),
      pending: Math.min(RULES.pendingCap, int(b.pending)),
      standing: Math.min(RULES.standingMax, int(b.standing)),
      savedDays: int(b.savedDays),
      day: int(b.day),
      ventures: Array.isArray(b.ventures) ? b.ventures.filter((v) => v && typeof v === "object" && !Array.isArray(v)).map((v) => ({ ...v })) : [],   // SB3 opens them (kind, stake, days, base); the dividend counts them
      loan: normalizeLoan(b.loan),   // SB2: the terms; what is owed lives in account.debt
      ...(b.taught === true ? { taught: true } : {}),   // SB4: the first-visit card has been put away
    };
  }
  function normalizeLoan(l) {
    if (!l || typeof l !== "object" || Array.isArray(l)) return null;
    const lodged = {};
    for (const k of VESSELS) if (int(l.lodged && l.lodged[k])) lodged[k] = int(l.lodged[k]);
    return { principal: int(l.principal), rate: Number.isFinite(Number(l.rate)) ? Number(l.rate) : RULES.loanRate, dueDay: int(l.dueDay), lodged, overdue: !!l.overdue };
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
  // SB2 loans. Rates are kept to two places so 5% less two points reads 0.03, not 0.030000000000000002.
  const loanCap = (b) => RULES.loanBase + RULES.loanPerStanding * int(b.standing);
  const lodgedCount = (lodged) => VESSELS.reduce((n, k) => n + int(lodged && lodged[k]), 0);
  const loanRate = (lodged) => Math.max(RULES.loanFloor, Math.round((RULES.loanRate - RULES.vesselPoint * lodgedCount(lodged)) * 100) / 100);
  const owedOf = (a) => int(a && a.debt);
  const newLoan = (b, principal) => ({ principal, rate: RULES.loanRate, dueDay: b.day + RULES.loanDays, lodged: {}, overdue: false });
  // A loan whose debt another source cleared (vows/debt.js claimStipend) is repaid: it closes before any loan action, as it
  // does at the next bank day (loanDay), so a short battle cannot leave the player holding a loan of 0.
  function settled(a) {
    const b = bankOf(a);
    if (!b.loan || owedOf(a)) return { a, b, line: null };
    const c = closeLoan(a, b);
    return { a: c.account, b: c.account.bank, line: `Your loan is cleared.${c.rose ? ` Your standing at the Bank rises to ${c.account.bank.standing}.` : ""}` };
  }
  const withLine = (r, line) => (line && r.ok ? { ...r, line: `${line} ${r.line}` } : r);
  function takeLoan(a0, n) {
    const { a, b, line } = settled(a0), want = int(n), cap = loanCap(b);
    if (!want) return { ok: false, reason: "Borrow how much?" };
    if (b.loan) return { ok: false, reason: "You already have a loan: repay it first." };
    if (owedOf(a)) return { ok: false, reason: `You still owe ${owedOf(a)} Seeds: clear the ledger first.` };
    if (want > cap) return { ok: false, reason: `The bank lends at most ${cap} at your standing (${b.standing}).` };
    const loan = newLoan(b, want);
    return withLine({ ok: true, account: { ...a, seeds: int(a.seeds) + want, debt: want, bank: { ...b, loan } }, line: `Borrowed ${want} Seeds at ${Math.round(loan.rate * 100)}%, due in ${RULES.loanDays} days.` }, line);
  }
  function lodgeVessel(a0, kind) {
    const { a, b } = settled(a0), purse = { shard: 0, bead: 0, orb: 0, ...((a && a.vessels) || {}) };
    if (!VESSELS.includes(kind)) return { ok: false, reason: "Lodge a shard, a bead or an orb." };
    if (!b.loan) return { ok: false, reason: "Vessels are lodged against a loan, and you have none." };
    if (b.loan.overdue) return { ok: false, reason: "The loan is overdue: the bank holds what was lodged." };
    if (loanRate(b.loan.lodged) <= RULES.loanFloor) return { ok: false, reason: `The rate is already at its floor (${Math.round(RULES.loanFloor * 100)}%).` };
    if (!int(purse[kind])) return { ok: false, reason: `You have no ${kind} to lodge.` };
    const lodged = { ...b.loan.lodged, [kind]: int(b.loan.lodged[kind]) + 1 }, rate = loanRate(lodged);
    return { ok: true, account: { ...a, vessels: { ...purse, [kind]: int(purse[kind]) - 1 }, bank: { ...b, loan: { ...b.loan, lodged, rate } } }, line: `Lodged a ${kind}: the loan's rate is now ${Math.round(rate * 100)}%.` };
  }
  // S1c (Mousing AD pass 1): clearing the ledger writes the debtsCleared deed, whichever path clears it.
  // claimStipend (vows/debt.js) stamps its own clears; repayLoan and the overdue garnish stamp theirs here.
  const stampCleared = (a) => { const deeds = { ...(a.deeds || {}) }; deeds.debtsCleared = (deeds.debtsCleared || 0) + 1; return { ...a, deeds }; };
  // Closing a loan: repaid by the due day and never overdue, the lodged vessels come home and standing rises by 1.
  function closeLoan(a, b) {
    const L = b.loan, onTime = !L.overdue && b.day <= L.dueDay, vessels = { shard: 0, bead: 0, orb: 0, ...((a && a.vessels) || {}) };
    if (onTime) for (const k of VESSELS) vessels[k] = int(vessels[k]) + int(L.lodged[k]);
    const standing = onTime ? Math.min(RULES.standingMax, b.standing + 1) : b.standing;
    return { account: { ...a, vessels, bank: { ...b, loan: null, standing } }, rose: standing > b.standing };
  }
  function repayLoan(a, n) {
    if (bankOf(a).loan && !owedOf(a)) { const st = settled(a); return { ok: true, paid: 0, account: st.a, line: st.line }; }
    const b = bankOf(a), owed = owedOf(a), want = int(n), seeds = int(a && a.seeds);
    if (!owed) return { ok: false, reason: "You owe the bank nothing." };
    if (!want) return { ok: false, reason: "Repay how much?" };
    if (!seeds) return { ok: false, reason: "You have no Seeds to repay with." };
    const paid = Math.min(want, seeds, owed);
    let account = { ...a, seeds: seeds - paid, debt: owed - paid, bank: b };
    if (account.debt === 0) account = stampCleared(account);
    if (account.debt > 0 || !b.loan) return { ok: true, paid, account, line: `Repaid ${paid} Seeds: ${account.debt} still owed.` };
    const c = closeLoan(account, b);
    return { ok: true, paid, account: c.account, line: `Repaid ${paid} Seeds: the loan is cleared.${c.rose ? ` Your standing at the Bank rises to ${c.account.bank.standing}.` : ""}` };
  }
  // In-battle debt carried home (vows/debt.js finishOwed; ui.js at settle) is added to account.debt. With no loan open it
  // opens one at the base rate, due in 10 bank days; only what fits under the loan cap bears interest.
  function foldDebt(a, seeds) {
    const b = bankOf(a), n = int(seeds), cap = loanCap(b);
    const loan = b.loan ? { ...b.loan, principal: Math.min(cap, b.loan.principal + n) } : newLoan(b, Math.min(cap, n));
    return { account: { ...a, debt: owedOf(a) + n, bank: { ...b, loan } }, line: "Debt carried home becomes a bank loan." };
  }
  // Buying on credit. Clean Books takes 15 points a rank off the markup. A loan whose debt is already cleared closes first, so new
  // debt cannot reopen it, and an open loan's interest stays on what was owed before the purchase.
  const creditPct = (a) => CREDIT.pct - CREDIT.pctPerRank * Math.max(0, Math.floor(a?.perks?.cleanBooks || 0));
  function credit(a0, price) {
    const seeds = int(a0 && a0.seeds), cost = int(price), short = cost - seeds;
    if (short <= 0) return { ok: true, account: { ...a0, seeds: seeds - cost }, owed: 0, short: 0 };
    if (owedOf(a0) >= CREDIT.stopAt) return { ok: false, reason: `No more credit: you owe ${owedOf(a0)} Seeds. Owe less than ${CREDIT.stopAt} first.` };
    if (short > CREDIT.short) return { ok: false, reason: `You are ${short} Seeds short, and credit covers at most ${CREDIT.short}.` };
    const { a } = settled(a0), before = owedOf(a), owed = Math.ceil(short * creditPct(a) / 100), b = bankOf(a);
    const bank = b.loan ? { bank: { ...b, loan: { ...b.loan, principal: Math.min(b.loan.principal, before) } } } : {};
    return { ok: true, account: { ...a, ...bank, seeds: 0, debt: before + owed }, owed, short };
  }
  function creditText(a) {
    const owes = owedOf(a) ? `You owe ${owedOf(a)} Seeds. ` : "";
    if (owedOf(a) >= CREDIT.stopAt) return `${owes}No more credit until you owe less than ${CREDIT.stopAt}.`;
    return `${owes}Up to ${CREDIT.short} Seeds short? Buy on credit: ${creditPct(a) / 100} times what you are short joins what you owe, and part of your battle pay goes to it until it is cleared.`;
  }
  // What the next bank day adds to a loan that is not due yet: the rate on the smaller of the loan's principal and what is owed. bankView names the same sum.
  const loanBearing = (a, L) => Math.min(L.principal, owedOf(a));
  const loanInterest = (a, L) => Math.floor(loanBearing(a, L) * L.rate + 1e-9);
  // The loan's part of the bank day (spec 2e steps 1 and 2): garnish an overdue loan, else add the day's interest.
  function loanDay(a, b, payout, lines) {
    if (!b.loan) return { a, b };
    if (!owedOf(a)) { const c = closeLoan(a, b); if (c.rose) lines.push(`Your loan is cleared. Your standing at the Bank rises to ${c.account.bank.standing}.`); return { a: c.account, b: c.account.bank }; }
    let L = b.loan, standing = b.standing;
    if (b.day >= L.dueDay) {
      if (!L.overdue) {
        const kept = lodgedCount(L.lodged), fell = standing > 0;
        L = { ...L, overdue: true, lodged: {} }; standing = Math.max(0, standing - 1);
        lines.push(`Your loan is overdue${kept ? `: the bank keeps the ${kept} lodged vessel${kept === 1 ? "" : "s"}` : ""}${fell ? `${kept ? ", and" : ":"} your standing at the Bank falls to ${standing}` : ""}.`);
      }
      const pay = int(payout), take = Math.min(owedOf(a), int(a.seeds), pay, Math.max(RULES.garnishMin, Math.floor(pay * RULES.garnishShare)));
      a = { ...a, seeds: int(a.seeds) - take, debt: owedOf(a) - take };
      if (take) lines.push(`The bank takes ${take} from this battle's pay.`);
      b = { ...b, standing, loan: L };
      if (!a.debt) { const c = closeLoan(stampCleared(a), b); lines.push("Your loan is cleared."); return { a: c.account, b: c.account.bank }; }
      lines.push(`Your loan: ${a.debt} owed, overdue.`);
      return { a, b };
    }
    const interest = loanInterest(a, L), left = L.dueDay - b.day - 1;
    a = { ...a, debt: owedOf(a) + interest };
    if (interest) lines.push(`The bank adds ${interest} interest to your loan (${Math.round(L.rate * 100)}%).`);
    lines.push(`Your loan: ${a.debt} owed, due in ${left > 1 ? `${left} days` : left === 1 ? "1 day" : "after this day"}.`);
    return { a, b };
  }
  // SB3 ventures. The count a venture reads is a running total, so the window is the count at maturity less the count at open.
  function ventureCount(a, kind) {
    const m = (a && a.market) || {};
    if (kind === "kiln") return int(m.fired);
    if (kind === "board") return int(a && a.board && a.board.done);
    if (kind === "stall") return int(m.soldTotal) + int(m.daySales);
    return 0;
  }
  const ventureMul = (kind, worked) => {
    const V = VENTURES[kind];
    if (!V || !worked) return VENTURE.idle;
    return Math.min(V.cap, Math.round((1 + V.per * worked) * 100) / 100);
  };
  function openVenture(a, kind, n) {
    const b = bankOf(a), stake = int(n), V = Object.hasOwn(VENTURES, kind) ? VENTURES[kind] : null;   // hasOwn: "constructor" is not a venture
    if (!V) return { ok: false, reason: "The bank runs a Kiln, a Board and a Stall Venture." };
    if (b.ventures.some((v) => v.kind === kind)) return { ok: false, reason: `Your ${V.name} is still running.` };
    if (stake < VENTURE.stakeMin || stake > VENTURE.stakeMax) return { ok: false, reason: `A stake is ${VENTURE.stakeMin} to ${VENTURE.stakeMax} Seeds.` };
    if (int(a && a.seeds) < stake) return { ok: false, reason: "You do not have that many Seeds." };
    const v = { kind, stake, days: 0, base: ventureCount(a, kind) };
    return { ok: true, account: { ...a, seeds: int(a.seeds) - stake, bank: { ...b, ventures: [...b.ventures, v] } }, line: `Opened the ${V.name} with ${stake} Seeds: it matures in ${VENTURE.days} bank days.` };
  }
  // Each bank day every venture ages a day; at 5 it matures. Returns the stakes (unminted), the profit wanted (to mint inside the
  // day's clamp), the still-running ventures and one line per matured venture to finish once the clamp has paid.
  // boardDone: contracts finished in this battle that ui.js adds to board.done only after the bank day (ui.js ~7132), so a
  // Board Venture maturing today counts its last battle's contract here (Fiferail AD SB3 pass 1).
  function ventureDay(a, b, boardDone = 0) {
    const running = [], matured = [];
    for (const v0 of b.ventures) {
      const v = { ...v0, days: int(v0.days) + 1, stake: Math.min(VENTURE.stakeMax, int(v0.stake)) };
      if (!Object.hasOwn(VENTURES, String(v.kind)) || v.stake < VENTURE.stakeMin || !Number.isFinite(v0.base)) continue;   // a junk entry from a bad save (no kind, stake or opening count; openVenture always writes all three) is dropped on its first bank day, paying nothing
      if (v.days < VENTURE.days) { running.push(v); continue; }
      const worked = Math.max(0, ventureCount(a, v.kind) + (v.kind === "board" ? int(boardDone) : 0) - int(v.base)), mul = ventureMul(v.kind, worked), back = Math.floor(int(v.stake) * Math.round(mul * 100) / 100);   // integer hundredths: 100 × 1.15 is 115, not 114.99…
      matured.push({ v, mul, back, stake: Math.min(int(v.stake), back), profit: Math.max(0, back - int(v.stake)) });
    }
    return { running, matured };
  }
  // Born rarity on purpose: Loot.rarityOf climbs when a piece is loved, and care must never raise this.
  function patronPay(a) {
    const pay = [...new Set(a?.museum?.placed || [])].reduce((n, id) => n + (PATRONS[Items.equipment[id]?.rarity] || 0), 0);
    return a?.perks?.curator ? Math.ceil(pay * 3 / 2) : pay;
  }
  function patronLine(a) {
    const pay = patronPay(a), when = `after each battle that reaches round ${RULES.minRounds}, win or lose`;
    return pay ? `Patrons leave you ${pay} Seed${pay === 1 ? "" : "s"} ${when}. Rarer pieces bring more. Caring for a piece never changes what it brings.`
      : `Place a piece and patrons will come to see it. They leave you Seeds ${when}.`;
  }
  function settleBankDay(a, { rounds = 0, test = false, payout = 0, boardDone = 0 } = {}) {
    if (test || int(rounds) < RULES.minRounds) return { account: a, lines: [], minted: 0 };
    const lines = [], flags = [];
    let b = bankOf(a);
    ({ a, b } = loanDay(a, b, payout, lines));
    const interest = savingsInterest(b.savings), dividend = dividendOf(b);   // a venture maturing today still counts for today's dividend (planner call)
    const vd = ventureDay(a, b, boardDone);
    // spec 2e: savings interest, then each matured venture's profit, then the dividend, all inside the one day's clamp
    const day = clampDay(b.pending, [interest, ...vd.matured.map((m) => m.profit), dividend]);
    const fromPending = mint(day.fromPending, flags), paidInterest = mint(day.paid[0], flags);
    const paidProfits = vd.matured.map((m, i) => mint(day.paid[1 + i], flags)), paidDividend = mint(day.paid[1 + vd.matured.length], flags);
    const stakes = vd.matured.reduce((n, m) => n + m.stake, 0), profit = paidProfits.reduce((n, p) => n + p, 0);
    const savings = b.savings + paidInterest;
    let { standing, savedDays } = b;
    if (savings >= RULES.savedMin) savedDays += 1;
    let rose = false;
    if (savedDays >= RULES.savedDaysPerStanding) { savedDays = 0; if (standing < RULES.standingMax) { standing += 1; rose = true; } }
    if (fromPending) lines.push(`The Bank pays what it held: +${fromPending}.`);
    if (paidInterest) lines.push(`The Bank: +${paidInterest} interest on your savings.${paidInterest === RULES.interestCap ? ` (the bank pays at most ${RULES.interestCap} a day)` : ""}`);
    vd.matured.forEach((m, i) => {
      const short = m.profit - paidProfits[i];   // profit the day's 55 could not pay: the held and vault-full lines below account for it
      lines.push(`The ${VENTURES[m.v.kind].name} matures: +${m.stake + paidProfits[i]} (stake ${m.v.stake} × ${m.mul}${short ? ` is ${m.back}; the bank's daily cap holds back ${short}` : ""}).${m.mul < 1 ? ` The bank keeps its ${Math.round((1 - VENTURE.idle) * 100)}% fee.` : ""}`);
    });
    if (paidDividend) lines.push(`The Bank's dividend: +${paidDividend} (standing ${b.standing}).`);
    if (day.pending) lines.push(`The bank holds ${day.pending} for tomorrow (at most ${RULES.pendingCap}).`);
    if (day.lost) lines.push(`The bank's vault is full: ${day.lost} more was not paid.`);
    if (rose) lines.push(`Your standing at the Bank rises to ${standing}.`);
    for (const f of flags) lines.push(`Mint: ${f}.`);
    const patrons = Mint.capped("museum", patronPay(a)).seeds;   // after loanDay, and never part of `payout`: a creditor takes nothing from it
    if (patrons) lines.push(`Patrons at the Museum: +${patrons}.`);
    const bank = { ...b, savings, pending: day.pending, standing, savedDays, day: b.day + 1, ventures: vd.running };
    return { account: { ...a, seeds: int(a.seeds) + fromPending + paidDividend + stakes + profit + patrons, bank }, lines, patrons, minted: fromPending + paidInterest + profit + paidDividend };
  }
  // SB4. What the Bank block shows. Each amount comes from the rule that will charge or pay it.
  const days = (n) => (n === 1 ? "1 bank day" : `${n} bank days`);
  const pct = (r) => `${Math.round(r * 100)}%`;
  const VENTURE_WORK = { kiln: ["each vessel you fire", 1], board: ["each Board contract you finish", 1], stall: ["every 40 Seeds you sell at the Stall", 40] };
  function bankView(a) {
    const b = bankOf(a), owed = owedOf(a), seeds = int(a && a.seeds), L = b.loan, purse = (a && a.vessels) || {}, left = L ? L.dueDay - b.day : 0;
    const state = L ? (!owed ? "paid" : L.overdue || left < 0 ? "overdue" : "open") : owed ? "credit" : "none";
    const loanText = {
      none: `Borrow up to ${loanCap(b)} Seeds at ${pct(RULES.loanRate)} a bank day, due in ${days(RULES.loanDays)}. Repay on time${b.standing < RULES.standingMax ? " and your standing rises" : " to keep your standing"}.`,
      credit: `You owe ${owed} Seeds on credit. It bears no interest. Clear it before you borrow.`,
      paid: "Your loan is paid. Close it to settle the terms.",
      overdue: `You owe ${owed} Seeds, overdue. After each battle that reaches round ${RULES.minRounds}, the bank takes ${pct(RULES.garnishShare)} of its pay until the loan is cleared: at least ${RULES.garnishMin}, or all of a smaller pay.`,
      open: !L ? "" : left <= 0 ? `You owe ${owed} Seeds, due now: repay before the next bank day.`
        : `You owe ${owed} Seeds, due in ${days(left)}. The next bank day adds ${loanInterest(a, L)}: ${pct(L.rate)} of the ${loanBearing(a, L)} that bears interest${Number.isInteger(+(loanBearing(a, L) * L.rate).toFixed(6)) ? "" : ", rounded down"}.`,
    }[state];
    const lodged = L ? VESSELS.filter((k) => int(L.lodged[k])).map((k) => `${int(L.lodged[k])} ${k}${int(L.lodged[k]) === 1 ? "" : "s"}`).join(", ") : "";
    const canLodge = state === "open" && loanRate(L.lodged) > RULES.loanFloor ? VESSELS.filter((k) => int(purse[k])).map((k) => ({ kind: k, have: int(purse[k]) })) : [];
    const due = savingsInterest(b.savings), next = clampDay(b.pending, [due]).paid[0];   // as settleBankDay pays: what the bank holds first, then the interest
    const ventures = Object.keys(VENTURES).map((kind) => {
      const V = VENTURES[kind], run = b.ventures.find((v) => v.kind === kind), [work, per] = VENTURE_WORK[kind];
      const mul = run ? ventureMul(kind, Math.max(0, ventureCount(a, kind) - int(run.base))) : null;
      return { kind, name: V.name, running: !!run, how: `${work[0].toUpperCase()}${work.slice(1)} adds ${pct(V.per * per)} to what comes back, up to ${pct(V.cap - 1)}.`,
        text: run ? `${run.stake} Seeds staked, back in ${days(Math.max(1, VENTURE.days - int(run.days)))}. So far: ${mul < 1 ? `the stake less the bank's ${pct(1 - VENTURE.idle)} fee` : `the stake and ${pct(mul - 1)} more`}.` : null };
    });
    return { day: b.day, seeds, taught: !!b.taught, pending: b.pending, owed, state, loanText, lodged, canLodge, ventures,
      savings: b.savings, standing: b.standing,
      lead: `Standing ${b.standing} of ${RULES.standingMax} · dividend ${dividendOf(b)} a bank day. A bank day turns after each real battle that reaches round ${RULES.minRounds}.`,
      savingsText: `${b.savings} of ${RULES.balanceCap} saved. Savings earn ${pct(RULES.savingsRate)} a bank day, at most ${RULES.interestCap}: ${next} at the next one${next < due ? `, since the Bank pays the ${b.pending} it holds first` : ""}.`,
      lodgeText: `A lodged vessel takes 1 point off the rate, to ${pct(RULES.loanFloor)} at the lowest. It comes home if you repay on time; overdue, the bank keeps it.`,
      ventureText: `Stake ${VENTURE.stakeMin} to ${VENTURE.stakeMax} Seeds for ${days(VENTURE.days)}; it cannot come out early. Do none of the work and the bank keeps a ${pct(1 - VENTURE.idle)} fee.`,
      capText: `The bank pays at most ${RULES.dayCap} new Seeds a bank day and holds ${RULES.pendingCap} more for the next. Past that, profit is not paid.${b.pending ? ` It holds ${b.pending} for you now.` : ""}`,
      amounts: { save: Math.min(seeds, 100), borrow: loanCap(b), repay: Math.min(owed, seeds), stake: VENTURE.stakeMin },
      card: [`Deposit Seeds. They stay yours: take them out any time.`, `Come back after a battle that reaches round ${RULES.minRounds}. Savings of ${Math.ceil(1 / RULES.savingsRate)} or more will have earned interest.`, `Open a venture, then work at it. The more you do, the more it pays.`] };
  }
  const meetBank = (a) => ({ ...a, bank: { ...bankOf(a), taught: true } });
  return { RULES, PATRONS, patronPay, patronLine, bankView, meetBank, bankOf, normalizeBank, deposit, withdraw, savingsInterest, dividendOf, clampDay, settleBankDay, loanCap, loanRate, takeLoan, lodgeVessel, repayLoan, foldDebt, openVenture, CREDIT, credit, creditText };
});
