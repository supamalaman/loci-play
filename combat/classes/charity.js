"use strict";
// Charity (The Investor IV2, claude-the-investor-spec): a gift of the giver's own Life Force or ΦF. Nothing is made: what arrives was paid.
// Sub-module convention (classes/class-runtime.js): target and resolve return null/false unless the ability is one of these four.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatCharity = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const IDS = new Set(["helpingHand", "directedGiving", "universalBeneficence", "theGivingPledge"]);
  const Pledge = () => typeof module === "object" && module.exports ? require("../investor/pledge.js") : globalThis.ConceptCombatPledge;   // IV4: its own rules, this file's recipients
  const RULES = { hand: 6, uses: 2, given: [1, 4], field: { total: 12, each: 4, people: 3, ward: 4, radius: 3 }, frees: 4 };
  const missing = (u, k) => Math.max(0, k === "lf" ? (u.maxLF ?? u.lf) - u.lf : (u.maxPF ?? u.pf) - u.pf);
  const used = (a, id) => a.giftsGiven?.[id] || 0;
  // Who may receive at all. Life Force and ΦF ask the same question before they ask about room.
  function barred(a, t) {
    if (!t || t.defeated || t.escaped || t.notArrived) return "Choose someone still standing.";
    if (t.id === a.id) return "You cannot give Life Force to yourself.";
    if (t.summon || t.clone || t.mirrorOf) return "Summoned and copied bodies cannot receive a gift.";
    if (t.kind === "asset") return "An Investment Ledger cannot receive a gift.";   // as MEND refuses one
    return null;
  }
  const reqVows = () => require("../vows/vows.js"), Vows = () => (typeof module === "object" && module.exports ? reqVows() : (typeof self !== "undefined" ? self : globalThis).ConceptCombatVows) || null;
  const sworn = (s, a, key) => (Vows()?.live(s, a) || []).map((v) => Vows().BOONS[v.boon]?.effect?.[key]).find(Boolean) || 0;   // Anonymous Benefactor, Give Until It Matters
  const handCap = (s, a) => (sworn(s, a, "handCap") || RULES.hand) + Math.max(0, a.perkMods?.ranks?.cheerfulGiver || 0);
  const reachOf = (s, a, m) => Math.max(m.range, (m.id || m.ability) === "directedGiving" ? sworn(s, a, "giftRange") : 0);
  const spare = (a) => Math.max(0, a.lf - 1);
  // Everyone Universal Beneficence could help, the most hurt first. `helped` is who it does help: the player's own pick (R-20261213-66), or the first three.
  function wounded(s, a, H) {
    return Object.values(s.actors).filter((t) => !barred(a, t) && t.side === a.side && missing(t, "lf") > 0 && H.dist(s, a.x, a.y, t.x, t.y) <= RULES.field.radius)
      .sort((x, y) => missing(y, "lf") - missing(x, "lf") || (x.id < y.id ? -1 : 1));
  }
  const helped = (s, a, H, people) => { const all = wounded(s, a, H); return (people ? all.filter((t) => people.includes(t.id)) : all).slice(0, RULES.field.people); };
  // What the page offers: who can be picked, how many at most, who starts picked, and whether there is anything to choose.
  const picksSome = (a) => a.primary === "selectivity" || a.secondary === "selectivity";   // opp-selectivity-enhances-charity (R-20261213-59): may leave one person out
  function choices(s, a, H) {
    const ids = wounded(s, a, H).map((t) => t.id), most = Math.min(RULES.field.people, ids.length);
    return { ids, most, first: ids.slice(0, most), open: ids.length > most || (picksSome(a) && most > 1) };
  }
  const Ledger = () => typeof module === "object" && module.exports ? require("../investor/ledger.js") : globalThis.ConceptCombatInvestorLedger;
  const steward = (a) => !a.clone && !a.mirrorOf && !a.summon && !a.traitsOff?.includes("stewardship")
    && (a.traits || []).some((t) => (t?.id || t) === "stewardship");

  function allocator(a) {
    const classes = typeof module === "object" && module.exports ? require("./class-builds.js") : globalThis.ConceptCombatClassBuilds;
    const passive = classes?.builds?.[a.character]?.passives?.the_allocator;
    return !!passive?.effect?.exactCapital && passive.trait === "stewardship" && steward(a);
  }

  // The menu, the target check and the transfer read the same live book. A signal marker can extend
  // the gift's reach, but it cannot stand beside the ledger in place of the donor.
  function capitalOffer(s, donor) {
    const a = s.actors[donor.id] || donor;
    if (a.primary !== "compound_interest" || a.secondary !== "charity") return { error: "Equip Compound Interest first and Charity second to give capital." };
    const L = Ledger(), book = L.ledgerOf(s, a.id);
    if (!book || book.capital < 1) return { error: "You need an active ledger with capital." };
    if (Math.abs(a.x - book.x) + Math.abs(a.y - book.y) > L.OPERATIONAL_RANGE) return { error: `Stand within ${L.OPERATIONAL_RANGE} tiles of your ledger to give capital.` };
    const error = L.spendCapitalGate(a, book);
    return error ? { error } : { book, max: Math.min(RULES.given[1], book.capital), exact: allocator(a) };
  }

  // Money for the fee alone is sufficient only if capital can fund the actual transfer.
  function canFund(s, donor, fee) {
    return donor.pf >= fee + RULES.given[0] || (donor.pf >= fee && !capitalOffer(s, donor).error);
  }

  // One settlement per recipient. Fees, nominal healing, relief wards and capital never qualify.
  function settled(s, a, t, n, resource, inst, H, text, why) {
    const funding = inst.funding || "personal";
    H.log(s, { kind: "gift", actor: a.id, target: t.id, ability: inst.ability, funding, resource, amount: n, text, why });
    if (funding !== "personal" || n < 4 || !steward(a) || a.stewardshipUsed || a.defeated || a.beatNo
        || s.answerTurn?.active || s.order?.[s.turnIndex] !== a.id) return;
    a.stewardshipUsed = true;
    const refund = Math.min(5, Math.max(0, a.tempoCapacity - a.tempo));
    a.tempo += refund;
    H.log(s, { kind: "tempo", actor: a.id, trait: "stewardship", amount: refund,
      text: `Stewardship. ${a.name} recovers ${refund} AP for giving ${n} ${resource === "lf" ? "LF" : "ΦF"}.` });
  }
  function target(s, a, m, tx, ty, H) {
    const id = m.id || m.ability; if (!IDS.has(id)) return null;
    if (id === "theGivingPledge") return Pledge().target(s, a, m, tx, ty, H);
    const fail = (error) => ({ ok: false, error });
    if (id === "universalBeneficence") {
      if (!spare(a)) return fail("You have insufficient Life Force to give.");
      const all = wounded(s, a, H), to = helped(s, a, H, m.people), most = Math.min(RULES.field.people, all.length);
      if (m.people != null && all.length) {
        if (!Array.isArray(m.people) || !m.people.length || to.length !== m.people.length || new Set(m.people).size !== m.people.length) return fail(`Choose up to ${most} wounded allies within 3.`);
        const selective = picksSome(a);
        if (to.length < most - (selective ? 1 : 0)) return fail(selective ? "Selectivity can leave one person out, not more." : "Only someone who also holds Selectivity can leave a person out.");
      }
      return to.length ? { ok: true, tiles: [[a.x, a.y]], targets: to.map((t) => t.id) } : fail("No one within 3 needs healing.");
    }
    if (used(a, id) >= RULES.uses) return fail(`${m.name} works twice a battle, and both are given.`);
    if (tx == null || !H.inside(s, tx, ty)) return fail("Choose who receives the gift.");
    const t = tx === a.x && ty === a.y ? a : H.actorAt(s, tx, ty), no = barred(a, t);
    if (no) return fail(id === "directedGiving" && t?.id === a.id ? "You cannot give ΦF to yourself." : no);
    const reach = reachOf(s, a, m); if (H.dist(s, a.x, a.y, t.x, t.y) > reach) return fail(`${m.name} reaches ${reach} tile${reach === 1 ? "" : "s"}.`);
    if (id === "helpingHand") {
      if (!missing(t, "lf")) return fail("This recipient does not need healing.");
      if (!spare(a)) return fail("You have insufficient Life Force to give.");
    } else {
      const [lo, hi] = RULES.given;
      if (m.given != null && !(Number.isInteger(m.given) && m.given >= lo && m.given <= hi)) return fail(`Give ${lo} to ${hi} ΦF.`);
      if (!missing(t, "pf")) return fail("This recipient has sufficient ΦF.");
      if (m.funding === "capital") {
        const offer = capitalOffer(s, a);
        if (offer.error) return fail(offer.error);
        if (m.ledgerId !== offer.book.id) return fail("The selected investment is no longer available.");
        if (a.pf < m.cost) return fail("Pay the casting fee from your own ΦF.");
        if (m.given != null && !offer.exact) return fail("Only The Allocator may choose an exact amount of capital.");
        if (m.given > offer.max) return fail("Your ledger holds less than that.");
        if (m.given > missing(t, "pf")) return fail(`This recipient can use only ${missing(t, "pf")} ΦF.`);
      } else {
        if (m.funding != null && m.funding !== "personal") return fail("Choose your own ΦF or ledger capital.");
        if (a.pf < m.cost + (m.given ?? lo)) return fail("You lack the resources required for this gift.");
      }
    }
    return { ok: true, tiles: [[tx, ty]], targets: [t.id] };
  }
  // Real help frees: 4 or more Life Force restored takes a turn off a Dependency hold (opp-charity-dampens-dependency).
  function loosen(t, n) {
    const d = t.status.dependent; if (!d || n < RULES.frees) return "";
    d.until -= 1; if (d.until < (t.ownerTurns || 0)) t.status.dependent = null;
    return ` ${t.name} leans on others a turn less.`;
  }
  function handOver(s, a, t, n, H) { a.lf -= n; t.lf += n; H.States?.healed?.(s, t, n); return loosen(t, n); }
  // Deception (opp-deception-disrupts-charity; R-20261213-59): a foe whose Manufactured Choice is up, in reach and short of ΦF, takes the gift.
  function taker(s, a, t, range, H) {
    return Object.values(s.actors).filter((f) => { const d = f.status?.decoy; return f.side !== a.side && f.id !== t.id && d && d.uses > 0 && (d.until == null || d.until >= (f.ownerTurns || 0)) && !barred(a, f) && missing(f, "pf") > 0 && H.dist(s, a.x, a.y, f.x, f.y) <= range; })
      .sort((x, y) => H.dist(s, a.x, a.y, x.x, x.y) - H.dist(s, a.x, a.y, y.x, y.y) || (x.id < y.id ? -1 : 1))[0] || null;
  }
  function resolve(s, a, inst, H) {
    const id = inst.ability; if (!IDS.has(id)) return false;
    if (id === "theGivingPledge") return Pledge().resolve(s, a, inst, H);
    if (id === "universalBeneficence") {
      let left = Math.min(RULES.field.total, spare(a)), given = 0;
      for (const t of helped(s, a, H, inst.people)) {
        const n = Math.min(RULES.field.each, missing(t, "lf"), left); if (n <= 0) continue;
        left -= n; given += n;
        const freed = handOver(s, a, t, n, H);
        if ((t.status.ward?.protection || 0) < RULES.field.ward) t.status.ward = { label: "Relief", owner: t.id, relief: true, protection: RULES.field.ward, expiresAt: (t.ownerTurns || 0) + 1 };
        settled(s, a, t, n, "lf", inst, H, `${a.name} gives ${t.name} ${n} Life Force through Universal Beneficence.${freed}`, ["A relief ward protects the recipient for 4 until their next turn. A stronger ward stays."]);
      }
      if (!given) H.log(s, { kind: "effect", actor: a.id, text: `${a.name}'s gift ${spare(a) ? "finds no one to help" : "fizzles: there is nothing left to give"}.` });
      return true;
    }
    const [x, y] = inst.tiles?.[0] || [], meant = x == null ? null : H.actorAt(s, x, y), lf = id === "helpingHand";
    const thief = !lf && !barred(a, meant) ? taker(s, a, meant, reachOf(s, a, inst), H) : null, t = thief || meant;
    const offer = !lf && inst.funding === "capital" ? capitalOffer(s, a) : null;
    if (offer && (offer.error || offer.book.id !== inst.ledgerId || (inst.given != null && (!offer.exact || inst.given > offer.max)))) {
      H.log(s, { kind: "act", actor: a.id, fizzled: true, text: `${inst.name} fizzles. ${offer.error || "The selected investment is no longer available."}` });
      return true;
    }
    const room = barred(a, t) ? 0 : missing(t, lf ? "lf" : "pf");
    const n = lf ? Math.min(handCap(s, a), room, spare(a)) : Math.min(inst.given ?? RULES.given[1], room, offer?.max ?? a.pf);
    if (n <= 0) { H.log(s, { kind: "act", actor: a.id, fizzled: true, text: `${inst.name} fizzles: ${barred(a, t) ? "there is no one left to receive it" : room ? "there is nothing left to give" : `${t.name} has no need of it now`}.` }); return true; }
    (a.giftsGiven ||= {})[id] = used(a, id) + 1;
    let freed = "";
    if (lf) freed = handOver(s, a, t, n, H);
    else {
      if (offer) {
        const book = offer.book;
        book.capital -= n; book.productiveSpent = true; book.mature = false;
        if (t.side === a.side) Ledger().spentWell(s, book);
        H.log(s, { kind: "ledger", event: "withdrawal", actor: a.id, target: book.id, amount: n, capital: book.capital,
          text: `${a.name} withdraws ${n} capital for Directed Giving. ${book.capital} remains.` });
        if (!book.capital) Ledger().closeLedger(s, book, H, `${book.name} closes empty.`, "depleted");
      } else a.pf -= n;
      t.pf += n;
    }
    if (thief) thief.status.decoy.uses -= 1;
    const text = thief ? `${t.name} takes the ${n} ΦF ${a.name} meant for ${meant.name}.`
      : `${a.name} gives ${t.name} ${n} ${lf ? "Life Force" : "ΦF"}${offer ? " from the ledger" : ""}.${freed}`;
    settled(s, a, t, n, lf ? "lf" : "pf", inst, H, text, [thief ? "Manufactured Choice redirects the gift and is spent." : "Nothing is owed for this gift."]);
    return true;
  }
  // Score the resources that can settle, not nominal amounts. Personal gifts must leave a fighting reserve.
  function aiValue(s, a, cand, H) {
    const id = cand.ability;
    if (!IDS.has(id)) return null;
    const care = steward(a) ? 2 : 0;
    const urgent = (t) => t.lf <= Math.max(12, t.maxLF * 0.30);
    const unsafe = (n) => a.lf - n < Math.max(8, a.maxLF * 0.25);
    if (id === "theGivingPledge") {
      const p = Pledge().plan(s, a, cand.target, H, cand.relief);
      if (p.error) return -1;
      const saved = p.rows.reduce((n, r) => n + r.heals, 0);
      const danger = p.rows.some((r) => urgent(s.actors[r.id]));
      if (saved < 6 && !danger) return -1;
      const wait = p.book.accrualsLeft && p.book.lf > p.book.maxLF / 2 && !danger ? 4 : 0;
      return saved + care + (danger ? 11 : 0) + p.rows.reduce((n, r) => n + r.ward * 0.4, 0) - wait;
    }
    if (id === "universalBeneficence") {
      const to = helped(s, a, H, cand.people);
      const amount = Math.min(RULES.field.total, to.reduce((n, t) => n + Math.min(RULES.field.each, missing(t, "lf")), 0));
      if (!amount || unsafe(amount) || (to.length < 2 && !to.some(urgent))) return -1;
      return amount + care + (to.some(urgent) ? 6 : 0);
    }
    const t = cand.target && H.actorAt(s, ...cand.target);
    if (barred(a, t) || t.side !== a.side || used(a, id) >= RULES.uses) return -1;
    if (id === "helpingHand") {
      const n = Math.min(handCap(s, a), missing(t, "lf"));
      if (!n || unsafe(n) || (!urgent(t) && (n < 4 || a.lf / a.maxLF <= t.lf / t.maxLF))) return -1;
      return n + care + (urgent(t) ? 10 : 0);
    }
    const capital = cand.funding === "capital", offer = capital && capitalOffer(s, a);
    if (capital && (offer.error || offer.book.id !== cand.ledgerId)) return -1;
    const fee = H.manifest?.(s, a, id, cand)?.cost ?? H.ability(id).cost;
    const n = Math.min(missing(t, "pf"), RULES.given[1], capital ? offer.max : a.pf - fee);
    if (n <= 0) return -1;
    const enables = (t.learned || []).some((key) => {
      const cost = H.ability(key)?.cost;
      return cost > t.pf && cost <= t.pf + n;
    });
    if (!enables && t.pf > t.maxPF / 3) return -1;
    if (!capital && a.pf - fee - n < 3) return -1;
    const expiring = capital && (!offer.book.accrualsLeft || offer.book.lf <= offer.book.maxLF / 2);
    return n + care + (enables ? 7 : 3) + (expiring ? 4 : 0) - (capital && !expiring ? 2 : 0);
  }
  return { RULES, IDS, choices, capitalOffer, canFund, target, resolve, aiValue, barred, missing, loosen };
});
