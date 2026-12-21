"use strict";
// The Giving Pledge (The Investor IV4, claude-the-investor-spec): the merge ultimate of Compound Interest and Charity. The whole book becomes relief.
//   plan(s, a, at, H, shares)  → who gets what, and what is lost. The page's preview and the cast both read this one function.
//   refuse / target / resolve  → called by classes/charity.js, which owns who may receive a gift at all.
//   pick / panel               → the page: choose a tile, change a share, give.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatPledge = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const ID = "theGivingPledge";
  const RULES = { need: 6, perCapital: 2, people: 3, each: 12, ward: 4, reach: 3, radius: 3 };
  const node = typeof module === "object" && !!module.exports;
  const Ledger = () => node ? require("./ledger.js") : globalThis.ConceptCombatInvestorLedger;
  // Charity calls the Pledge for this ultimate. Read its shared gift rules only at cast or preview time.
  const reqCharity = () => require("../classes/charity.js");
  const Charity = () => node ? reqCharity() : globalThis.ConceptCombatCharity;
  const far = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
  const held = (t) => t.status?.ward?.protection || 0;

  function refuse(s, donor) {
    const a = s.actors[donor.id] || donor, L = Ledger(), book = L.ledgerOf(s, a.id);   // targeting may hand in a copy that stands on the book
    if (!book) return "You have no investment to give.";
    if (far([a.x, a.y], [book.x, book.y]) > L.OPERATIONAL_RANGE) return "You are outside your investment's operational range.";
    if (book.capital < RULES.need) return `The Giving Pledge needs ${RULES.need} capital.`;
    return L.spendCapitalGate(a, book);
  }

  // Everyone it could help from this tile, the most hurt first.
  function people(s, a, at, H) {
    const C = Charity();
    return Object.values(s.actors).filter((t) => !C.barred(a, t) && t.side === a.side && C.missing(t, "lf") > 0 && H.dist(s, at[0], at[1], t.x, t.y) <= RULES.radius)
      .sort((x, y) => C.missing(y, "lf") - C.missing(x, "lf") || (x.id < y.id ? -1 : 1));
  }

  // Life Force first, the most hurt first; then what is left becomes wards, in the same order.
  function split(budget, list) {
    const out = {}, C = Charity(); let left = budget;
    const add = (t, want) => { const n = Math.min(left, want, RULES.each - (out[t.id] || 0)); if (n > 0) { out[t.id] = (out[t.id] || 0) + n; left -= n; } };
    const first = list.slice(0, RULES.people);
    for (const t of first) add(t, C.missing(t, "lf"));
    for (const t of first) {
      if (!out[t.id]) continue;
      // A ward replaces the old one only when stronger. Pass an unusable remainder to the next ally.
      const offer = Math.min(left, RULES.ward, RULES.each - out[t.id]);
      if (offer > held(t)) add(t, offer);
    }
    return out;
  }

  function plan(s, donor, at, H, shares = null) {
    const no = refuse(s, donor); if (no) return { error: no };
    const a = s.actors[donor.id] || donor, book = Ledger().ledgerOf(s, a.id), C = Charity();
    if (!at || !(at[0] >= 0 && at[1] >= 0 && at[0] < s.arena.w && at[1] < s.arena.h)) return { error: "Choose a tile to give around." };
    if (far(at, [book.x, book.y]) > RULES.reach) return { error: `Choose a tile within ${RULES.reach} of your ledger.` };
    const all = people(s, a, at, H), budget = RULES.perCapital * book.capital;
    if (!all.length) return { error: `No one within ${RULES.radius} of that tile needs healing.` };
    const ids = shares && typeof shares === "object" ? Object.keys(shares) : null;
    if (shares != null) {
      if (!ids?.length || ids.length > RULES.people) return { error: `Choose one to ${RULES.people} people.` };
      if (ids.some((id) => !all.some((t) => t.id === id))) return { error: "Choose wounded allies in the field." };
      if (ids.some((id) => !Number.isInteger(shares[id]) || shares[id] < 1 || shares[id] > RULES.each)) return { error: `Give each person 1 to ${RULES.each}.` };
      if (ids.reduce((n, id) => n + shares[id], 0) > budget) return { error: `Your ledger is worth ${budget} relief.` };
    }
    const given = shares || split(budget, all);
    const rows = all.filter((t) => given[t.id]).map((t) => {
      const n = given[t.id], heals = Math.min(n, C.missing(t, "lf")), spare = Math.min(RULES.ward, n - heals), ward = spare > held(t) ? spare : 0;
      return { id: t.id, name: t.name, given: n, heals, ward, kept: ward ? 0 : held(t), lost: n - heals - ward };
    });
    const used = rows.reduce((n, r) => n + r.given, 0);
    return { book, capital: book.capital, budget, all, rows, left: budget - used, lost: budget - used + rows.reduce((n, r) => n + r.lost, 0) };
  }

  // Its tiles are the people it helps. No foe stands on them, so the announcement gives nobody a reaction to a gift.
  function target(s, a, m, tx, ty, H) {
    const p = plan(s, a, tx == null ? null : [tx, ty], H, m.relief ?? null);
    return p.error ? { ok: false, error: p.error } : { ok: true, tiles: p.rows.map((r) => [s.actors[r.id].x, s.actors[r.id].y]), targets: p.rows.map((r) => r.id), aim: [tx, ty] };
  }

  const says = (r) => [r.heals ? `${r.heals} Life Force` : "", r.ward ? `a ward of ${r.ward}` : ""].filter(Boolean).join(" and ");
  function resolve(s, a, inst, H) {
    const p = plan(s, a, inst.aim, H, inst.relief ?? null);
    if (p.error) { H.log(s, { kind: "act", actor: a.id, fizzled: true, text: `The Giving Pledge fizzles. ${p.error}` }); return true; }
    a.pledgeUsed = true; p.book.productiveSpent = true;
    Ledger().closeLedger(s, p.book, H, `${a.name} gives the whole ledger away. ${p.capital} capital becomes ${p.budget} relief${p.lost ? `, and ${p.lost} of it finds no use` : ""}.`, "pledge");
    for (const r of p.rows) {
      const t = s.actors[r.id];
      t.lf += r.heals; H.States?.healed?.(s, t, r.heals);
      const freed = Charity().loosen(t, r.heals);
      if (r.ward) t.status.ward = { label: "Relief", owner: t.id, relief: true, protection: r.ward, expiresAt: (t.ownerTurns || 0) + 1 };
      H.log(s, { kind: "gift", actor: a.id, target: t.id, ability: ID, funding: "capital", resource: "lf", amount: r.heals, ward: r.ward, text: `${t.name} receives ${says(r)} from the Giving Pledge.${freed}`,
        why: ["Two relief for each point of capital, 12 a person at most. No announcement or reveal adds to it.", ...(r.kept ? [`${t.name} already has a ward of ${r.kept}, so it stays.`] : [])] });
    }
    return true;
  }

  // ── The page. `sel` is the cast being aimed: sel.relief = { at, shares } once a tile is chosen.
  const sharesOf = (sel) => sel.relief?.shares || undefined;
  function pick(sel, s, a, at, H) {
    const r = sel.relief;
    if (r && r.at[0] === at[0] && r.at[1] === at[1]) return "give";
    const p = plan(s, a, at, H); if (p.error) return p.error;
    sel.relief = { at, shares: Object.fromEntries(p.rows.map((q) => [q.id, q.given])) };
    return null;
  }
  // A share of 0 leaves the person out. What others hold is never taken from them: the list offers only what is left.
  function share(sel, s, a, id, n, H) {
    const next = { ...sel.relief.shares }; if (n > 0) next[id] = n; else delete next[id];
    const p = plan(s, a, sel.relief.at, H, next); if (p.error) return p.error;
    sel.relief.shares = next; return null;
  }
  function panel(sel, s, a, H, esc) {
    const rule = `Your investment will be permanently closed for this battle.`;
    if (!sel.relief) return `<div class="cc-edge-note">Choose a ringed tile within ${RULES.reach} of your ledger. Wounded allies within ${RULES.radius} of it can receive. ${rule}</div>`;
    const p = plan(s, a, sel.relief.at, H, sel.relief.shares);
    if (p.error) return `<div class="cc-bad">${esc(p.error)}</div>`;
    const full = p.rows.length >= RULES.people;
    const line = (t) => { const r = p.rows.find((q) => q.id === t.id), now = r?.given || 0, most = !r && full ? 0 : Math.min(RULES.each, now + p.left);
      return `<li><label>${esc(t.name)} <select data-pledge="${esc(t.id)}" ${most ? "" : "disabled"}>${Array.from({ length: most + 1 }, (_, n) => `<option value="${n}" ${n === now ? "selected" : ""}>${n}</option>`).join("")}</select></label> <small>${r ? `Receives ${says(r)}.${r.kept ? ` A ward of ${r.kept} stays.` : ""}${r.lost ? ` ${r.lost} unused.` : ""}` : full ? `Set another share to 0 first.` : `Missing ${t.maxLF - t.lf} Life Force.`}</small></li>`; };
    return `<div class="cc-edge-note"><b>Distribute ${p.budget} relief points among up to ${RULES.people} recipients.</b> Each recipient may receive up to ${RULES.each} points. ${rule}
      <ul class="cc-pledge">${p.all.map(line).join("")}</ul>
      <div class="cc-pledge-foot"><small>${p.lost ? `${p.lost} of ${p.budget} will be lost.` : "All of it is used."}</small>
      <button type="button" data-pledge-give>Give ${p.budget - p.left} relief</button><small>Enter to give</small></div></div>`;
  }
  return { ID, RULES, refuse, people, split, plan, target, resolve, pick, share, sharesOf, panel };
});
