"use strict";
// Contract board (W4.2 build): the town notice-board. Three postings,
// refreshed every battle, each naming ITS victory. Take the job, fight
// THEIR fight, collect. One at a time; abandon clean; expiry rots.
// Proof is the battle record (the ledger is the witness). Payouts price
// under the W4.1 mint cap. Conditions the live game cannot verify yet
// stay registry-listed but never generate (no bait jobs!).
//   RULES                                    → tunables (size, expiry, bases, multipliers)
//   LIVE                                     → verifiable condition ids (registry order)
//   ERRANDS                                  → jobs you earn by doing a thing, not by winning: close a case, finish a dive
//   errandsFor(account)                      → the errands this account can do now (a case job needs an open case)
//   finish(account, condition)               → { ok, account, seeds, line }: pays the accepted errand at the moment it is done, once, and takes it down
//   STUBS                                    → listed, ungenerated until their systems land
//   generate({ seed, battles, lastIds, roster }) → 3 postings (seeded, no immediate reposts)
//   refresh(account, { seed })               → expire + refill after a battle (accepted stays pinned)
//   accept(account, id) / abandon(account)   → one at a time; walk away clean
//   verify(mission, record)                  → { ok, reason } (proof over the record)
//   groups(postings)                         → [{ id, head, jobs }] in board order, empty groups left out; every posting is in exactly one
//   lockLines()                              → what each kind of work still to come waits on, in plain words
//   note(battles)                            → the Conspiracy Theorist's note that is up at this count of battles, or null; it only reads, so reopening the board shows the same one
//   settle(mission, record)                  → payout seeds or 0 (a wanted head is paid by the Bingo Book, so 0 here)
// Wanted heads (interaction perks S2b, I-02): a bingoBounty posting lists its target in the Bingo Book for as long as it
// hangs on the board. Any won battle that beats, persuades or seals a listed head collects (account/loot.js finishBattle);
// accepting the job keeps the posting up through the next refreshes, and can send you to the fight.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./mint.js"));
  else root.ConceptCombatBoard = factory(root.ConceptCombatMint);
})(typeof self !== "undefined" ? self : this, function (MINT) {
  const CL = () => (typeof module === "object" && module.exports ? require("../cards/cards-loot.js") : (typeof self !== "undefined" ? self : this).ConceptCombatCardsLoot);   // lazy: board.js loads before the cards tags on the town pages
  const need = (path, name) => (typeof module === "object" && module.exports ? require(path) : (typeof self !== "undefined" ? self : globalThis)[name]);   // lazy, like CL
  const Book = () => need("../law/bingo.js", "ConceptCombatBingo"), person = (id) => need("../content.js", "ConceptCombatContent")?.characters?.[id];
  const HOUSE = "the Notice Board";   // the poster of every wanted head this board lists
  const RULES = { postings: 3, expiryBattles: 3,
    bases: { assassinate: 18, survive: 12, escape: 14, noDamage: 20, solo: 16, turnLimit: 14, noUlts: 15, vowBound: 12, convert: 14, capture: 14, kneeVictory: 22, trialWin: 12, bingoBounty: 20, caseSolved: 14, diveDone: 14 },   // the last four are the non-lethal jobs Fame opens (FAME.md E7; PROVISIONAL, under the mint cap)
    constraintMul: { solo: 1.5, turnLimit: 1.4, noUlts: 1.3, noDamage: 1.6 } };
  const LIVE = ["assassinate", "survive", "escape", "noDamage", "solo", "turnLimit", "noUlts", "vowBound", "bingoBounty"];
  const FAME_LIVE = ["convert", "capture", "kneeVictory", "trialWin"];   // Fame F2 (FAME.md E7): non-lethal jobs, offered from Fame 2, verified from the finished battle's Fame rows
  const FAME_MIN = 2;
  // Errands (QB2, R-20261224-47 and -52): 14 Seeds each, no other terms, at most one of each on a board. They roll apart from
  // LIVE, so no other posting's draw changes. A case closes as a battle ends (account/casebook.js settle), so its job is paid
  // with that battle through CHECKS and settle; a dive ends in town, so ui.js showDive calls finish.
  const ERRANDS = ["caseSolved", "diveDone"], ERRAND_CHANCE = 1 / 3;   // about as often as any one kind in LIVE turns up among three; PROVISIONAL
  const errandsFor = (account) => ERRANDS.filter((id) => id !== "caseSolved" || Object.keys(account?.cases?.open || {}).length > 0);
  const STUBS = ["revelationFirst", "ladderRanked", "tabooBound", "kitLocked", "kneesOnly"];
  const LOCKS = { ladderRanked: "Ranked bout: waits on the Ladder." };   // a stub with no line of its own is covered once by MORE_WORK (R-20261224-47)
  const MORE_WORK = "More kinds of work are on the way.";
  const groupOf = (m) => m.condition === "bingoBounty" ? "wanted" : FAME_LIVE.includes(m.condition) ? "offers" : "postings";
  const HEADS = [["postings", "Postings"], ["wanted", "Wanted heads"], ["offers", "Offers"]];   // R-20261217-01
  function groups(postings) {
    return HEADS.map(([id, head]) => ({ id, head, jobs: (postings || []).filter((m) => groupOf(m) === id) })).filter((g) => g.jobs.length);
  }
  // The Conspiracy Theorist (PB3, claude-passers-by-2-spec): one visit in three a note is up. It isn't a job. Mala approved these four as written
  // (R-20261228-54): they suspect the Anti-Dream Department, and no line may name a leader, give a motive or hint at who is behind it.
  const NOTES = ["They say the Anti-Dream Department keeps people safe. I asked how. They asked for my address.",
    "I pin what I find here. By morning it's gone, so I pin it again.",
    "Something in the Department is rotten, and I mean to print it.",
    "If you've met their agents, write down what they said. Then hide the paper."];
  const NOTE_EVERY = 3, NOTE_BY = "Pinned by the Conspiracy Theorist";
  function note(battles) {   // the third visit of every three, and the four in turn
    const n = Math.max(0, Math.floor(Number(battles) || 0));
    return n % NOTE_EVERY === NOTE_EVERY - 1 ? { text: NOTES[Math.floor(n / NOTE_EVERY) % NOTES.length], by: NOTE_BY } : null;
  }
  function lockLines() {
    return [...STUBS.filter((id) => LOCKS[id]).map((id) => LOCKS[id]), ...(STUBS.some((id) => !LOCKS[id]) ? [MORE_WORK] : [])];
  }
  const nameOf = (id) => person(id)?.name || String(id).replace(/_/g, " ").replace(/\b[a-z]/g, (c) => c.toUpperCase());   // a saved job can outlive its character; the id then still reads as a name
  const TERMS = { solo: () => "alone", noUlts: () => "no ultimates from your side", noDamage: () => "nobody on your side hurt", turnLimit: (m) => `within ${m.cn || 8} rounds` };   // the same limits CONSTRAINT_CHECKS holds; ui.js counts hits and ultimates for the whole side
  const roll = (seed, tag) => {
    let h = 2166136261;
    for (const c of `${seed}:${tag}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
  const pick = (seed, tag, arr) => arr[Math.floor(roll(seed, tag) * arr.length)];
  function price(condition, diff, constraints) {
    let p = (RULES.bases[condition] || 10) * diff;
    for (const c of constraints || []) p *= RULES.constraintMul[c] || 1;
    return MINT.capped("board", Math.round(p)).seeds;
  }
  function draft(seed, i, battles, roster, fame = 0, level = 1) {
    const condition = pick(seed, `board:cond:${i}`, fame >= FAME_MIN ? [...LIVE, ...FAME_LIVE] : LIVE);   // old accounts at Fame 0 or 1 draw exactly the old pool
    const m = { id: `b${battles}-${condition}-${i}`, condition, constraints: [], expiresAt: battles + RULES.expiryBattles };
    let diff = 1;
    if (condition === "assassinate") m.target = pick(seed, `board:target:${i}`, roster.length ? roster : ["student"]);
    if (condition === "bingoBounty") {   // an Omega threat is never a job (PERKS.md Decision 6); a wanted head carries no other terms
      const heads = roster.filter((id) => !person(id)?.omega);
      return { ...m, target: pick(seed, `board:target:${i}`, heads.length ? heads : ["student"]), payout: price(condition, 1, []) };
    }
    if (condition === "survive") { m.n = 3 + Math.floor(roll(seed, `board:n:${i}`) * 4); diff = m.n / 3; }
    if (condition === "turnLimit") { m.n = 4 + Math.floor(roll(seed, `board:n:${i}`) * 5); diff = 9 / m.n; }
    const pool = ["solo", "noUlts", "turnLimit", "noDamage"].filter((c) => c !== condition && !(condition === "turnLimit" && c === "turnLimit"));
    const nCon = Math.floor(roll(seed, `board:nc:${i}`) * 3);   // 0–2 constraints
    for (let k = 0; k < nCon; k++) {
      const c = pick(seed, `board:con:${i}:${k}`, pool);
      if (!m.constraints.includes(c)) m.constraints.push(c);
    }
    if (m.constraints.includes("turnLimit") && condition !== "turnLimit") m.cn = 6 + Math.floor(roll(seed, `board:cn:${i}`) * 4);
    m.payout = price(condition, diff, m.constraints);
    if (m.constraints.length) m.card = CL()?.rollCard(null, { seed, tag: `board:card:${i}`, level }) || null;   // Battle Cards (C6a): a constrained job pays a card in kind (never legendary, never staged), its rarity rolled at the player's level like a battle drop
    return m;
  }
  // A04 Hunter's License: one extra posting per rank (cap 1 → 4 postings). Mindless roster still draws only LIVE jobs.
  function postingCap(account) { return RULES.postings + Math.max(0, account?.perks?.huntersLicense || 0); }
  const sameErrand = (a, b) => ERRANDS.includes(a?.condition) && a.condition === b.condition;
  const sameHead = (a, b) => a?.condition === "bingoBounty" && b.condition === "bingoBounty" && a.target === b.target;
  // The Book lists exactly the heads on the board: a posting that goes takes its head with it. Other posters' heads are left alone.
  function listHeads(account) {
    const wanted = account.board.postings.filter((p) => p.condition === "bingoBounty"), B = Book();
    if (!B || (!wanted.length && !account.bingo?.bounties)) return;
    const store = account.bingo = account.bingo?.bounties ? account.bingo : B.createStore();
    for (const b of B.list(store)) if (b.poster === HOUSE && !wanted.some((p) => p.target === b.head)) delete store.bounties[b.head];
    for (const p of wanted) if (!store.bounties[p.target]) B.post(store, { head: p.target, poster: HOUSE, amount: p.payout, battle: account.battles || 0 });
  }
  function generate({ seed = 1, battles = 0, lastIds = [], roster = [], fame = 0, level = 1, postings = RULES.postings, errands = [] } = {}) {
    const out = [], want = Math.max(1, postings | 0);
    let guard = 0;
    while (out.length < want && guard++ < 40) {
      const m = draft(`${seed}:${guard}`, out.length, battles, roster, fame, level);
      if (lastIds.includes(m.id) || out.some((o) => o.id === m.id || sameHead(o, m))) continue;
      out.push(m);
    }
    // An errand takes the place of a drawn job, from the front: refresh drops from the back when an accepted job is kept.
    errands.filter((id) => roll(seed, `board:errand:${id}`) < ERRAND_CHANCE).slice(0, out.length).forEach((condition, i) => {
      const id = `b${battles}-${condition}-${i}`;
      if (!lastIds.includes(id)) out[i] = { id, condition, constraints: [], expiresAt: battles + RULES.expiryBattles, payout: price(condition, 1, []) };
    });
    return out;
  }
  function state(a) { return (a.board ||= { postings: [], accepted: null, lastIds: [], done: 0 }); }
  function refresh(account, { seed = 1, roster = [], fame = 0, parted = false } = {}) {
    const b = state(account), battles = account.battles || 0, cap = postingCap(account);
    b.lastIds = b.postings.map((p) => p.id);
    // Passage pays no contract. Keep the last live attempt without reviving expired work.
    const active = b.postings.find((p) => p.id === b.accepted);
    const kept = parted && active?.expiresAt === battles ? { ...active, expiresAt: battles + 1 }
      : active?.expiresAt > battles ? active : null;
    if (b.accepted && !kept) b.accepted = null;   // the accepted job rotted off the board (no back-pay, no penalty)
    const fresh = generate({ seed: `${seed}:b${battles}`, battles, lastIds: b.lastIds, roster, fame, level: account.level || 1, postings: cap, errands: errandsFor(account) })
      .filter((p) => p.id !== b.accepted && !sameHead(kept, p) && !sameErrand(kept, p)).slice(0, cap - (kept ? 1 : 0));
    b.postings = [...(kept ? [kept] : []), ...fresh];
    listHeads(account);
    return account;
  }
  function accept(account, id) {
    const b = state(account);
    if (b.accepted) return { ok: false, error: "One job at a time: finish or abandon before the next." };
    const m = b.postings.find((p) => p.id === id);
    if (!m) return { ok: false, error: "That posting is gone." };
    if (m.expiresAt <= (account.battles || 0)) return { ok: false, error: "That posting rotted off the board." };
    b.accepted = id;
    return { ok: true };
  }
  function abandon(account) {
    const b = state(account);
    b.accepted = null;   // walk away clean: no penalty, no pay
    return account;
  }
  // On its last battle a job can still be paid, as settle allows: the count has already moved on by then, and refresh, which takes the job down, comes after.
  function finish(account, condition) {
    const b = account?.board, m = b?.accepted ? (b.postings || []).find((p) => p.id === b.accepted) : null;
    if (!m || m.condition !== condition || !ERRANDS.includes(condition) || m.expiresAt < (account.battles || 0)) return { ok: false, account, seeds: 0, line: "" };
    const seeds = MINT.capped("board", m.payout).seeds;
    return { ok: true, seeds, line: `Contract complete: ${describe(m, account)}.`,
      account: { ...account, seeds: (account.seeds || 0) + seeds, board: { ...b, accepted: null, done: (b.done || 0) + 1, postings: b.postings.filter((p) => p !== m) } } };
  }
  // Proof over the battle record (ui.js builds it at finish from the log +
  // outcome; the ledger is the witness). record: { winner, round, beaten[],
  // vowsKept, casesClosed, foughtBeside[], escaped[], playerStanding, playerDamaged, playerUlts }.
  const CHECKS = {
    assassinate: (m, r) => r.beaten.includes(m.target) ? null : `${nameOf(m.target)} still stands.`,
    survive: (m, r) => r.round >= m.n && r.playerStanding && r.winner !== "enemy" ? null : `did not stand through round ${m.n}.`,   // audit 1.3.446: a knockout or a loss is not survival
    escape: (m, r) => r.escaped.includes("player") ? null : "you did not get out.",   // audit 1.3.446: you, not a summon or ally who left
    noDamage: (m, r) => r.winner === "player" && !r.playerDamaged ? null : "took a hit (or the win).",
    solo: (m, r) => r.winner === "player" && !r.foughtBeside.length ? null : "not alone (or not a win).",
    turnLimit: (m, r) => r.winner === "player" && r.round <= m.n ? null : `over ${m.n} rounds (or not a win).`,
    noUlts: (m, r) => r.winner === "player" && !r.playerUlts ? null : "an ult went off (or not a win).",
    bingoBounty: (m, r) => r.winner === "player" && (r.heads || []).some((h) => h.head === m.target) ? null : `${nameOf(m.target)} is still at large.`,
    vowBound: (m, r) => r.winner === "player" && r.vowsKept > 0 ? null : "no kept vow (or not a win).",
    caseSolved: (m, r) => r.casesClosed > 0 ? null : "no case has closed since you took it.",   // win or lose: the verdict closes it
    diveDone: () => "the dive is still to do.",   // never a battle's to pay: finish() pays it at the rope
    // Fame F2: the record carries `fameRows`, the row names Fame.eventsFrom read off the finished battle (persuade, spared, knockout, sealed, tamed, presence, bonus, trial).
    convert: (m, r) => r.winner === "player" && (r.fameRows || []).includes("persuade") ? null : "no foe came to terms (or not a win).",
    capture: (m, r) => r.winner === "player" && (r.fameRows || []).some((x) => x === "sealed" || x === "tamed") ? null : "nothing was sealed or tamed (or not a win).",
    kneeVictory: (m, r) => r.winner === "player" && (r.fameRows || []).includes("presence") ? null : "no victory by presence (or not a win).",
    trialWin: (m, r) => r.winner === "player" && (r.fameRows || []).includes("trial") ? null : "no trial was won (or not a win).",
  };
  const CONSTRAINT_CHECKS = {
    solo: (m, r) => r.foughtBeside.length ? "broke solo." : null,
    noUlts: (m, r) => r.playerUlts ? "broke no-ults." : null,
    turnLimit: (m, r) => r.round > (m.cn || 8) ? `broke the ${m.cn || 8}-round leash.` : null,
    noDamage: (m, r) => r.playerDamaged ? "broke no-damage." : null,
  };
  function verify(mission, record) {
    if (!mission) return { ok: false, reason: "no mission" };
    const check = CHECKS[mission.condition];
    if (!check) return { ok: false, reason: `${mission.condition} is not verifiable yet.` };
    const fail = check(mission, record);
    if (fail) return { ok: false, reason: fail };
    for (const c of mission.constraints || []) {
      const cf = (CONSTRAINT_CHECKS[c] || (() => null))(mission, record);
      if (cf) return { ok: false, reason: cf };
    }
    return { ok: true, reason: "the ledger witnesses it." };
  }
  function settle(mission, record) {
    const v = verify(mission, record);
    return v.ok && mission.condition !== "bingoBounty" ? mission.payout : 0;
  }
  function describe(m, account = null) {
    if (m.condition === "bingoBounty") return `Wanted: ${nameOf(m.target)}, ${Book()?.quote(m.payout, Book().boostsOf(account)) || `${m.payout} Seeds`}`;
    const bits = { assassinate: `Assassinate ${nameOf(m.target)}`, survive: `Survive ${m.n} rounds`, escape: "Get out alive",
      noDamage: "Win with nobody on your side hurt", solo: "Win solo", turnLimit: `Win in ${m.n} rounds`, noUlts: "Win with no ultimates from your side", vowBound: "Win with a kept vow",
      convert: "Win a foe over", capture: "Seal or tame a foe", kneeVictory: "Win by presence", trialWin: "Win a trial",
      caseSolved: "See one of the court's open cases closed", diveDone: "Dive the Pond, reach a ruin and come back up" };
    const card = m.card ? CL()?.cardName?.(m.card) || null : null;
    return `${bits[m.condition] || m.condition}${(m.constraints || []).length ? ` (${m.constraints.map((c) => TERMS[c]?.(m) || c).join(", ")})` : ""} — ${m.payout} Seeds${card ? ` + ${card}` : ""}`;
  }
  return { note, NOTES, NOTE_EVERY, RULES, LIVE, ERRANDS, errandsFor, finish, FAME_LIVE, FAME_MIN, STUBS, groups, lockLines, postingCap, generate, refresh, accept, abandon, verify, settle, describe };
});
