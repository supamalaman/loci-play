"use strict";
// Charity (The Investor IV2, claude-the-investor-spec): a gift of the giver's own Life Force or ΦF. Nothing is made: what arrives was paid.
// Sub-module convention (classes/class-runtime.js): target and resolve return null/false unless the ability is one of these three.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatCharity = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const IDS = new Set(["helpingHand", "directedGiving", "universalBeneficence"]);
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
  function target(s, a, m, tx, ty, H) {
    const id = m.id || m.ability; if (!IDS.has(id)) return null;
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
      if (a.pf < m.cost + (m.given ?? lo)) return fail("You lack the resources required for this gift.");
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
    const say = (text, why, t) => H.log(s, { kind: "effect", actor: a.id, target: t?.id, text, why });
    if (id === "universalBeneficence") {
      let left = Math.min(RULES.field.total, spare(a)); const got = []; let freed = "";
      for (const t of helped(s, a, H, inst.people)) {
        const n = Math.min(RULES.field.each, missing(t, "lf"), left); if (n <= 0) continue;
        left -= n; freed += handOver(s, a, t, n, H); got.push(`${t.name} +${n}`);
        if ((t.status.ward?.protection || 0) < RULES.field.ward) t.status.ward = { label: "Relief", owner: t.id, relief: true, protection: RULES.field.ward, expiresAt: (t.ownerTurns || 0) + 1 };
      }
      say(got.length ? `${a.name} gives their own Life Force: ${got.join(", ")}.${freed}` : `${a.name}'s gift ${spare(a) ? "finds no one to help" : "fizzles: there is nothing left to give"}.`, ["Each one healed is also warded for 4 until their next turn."]);
      return true;
    }
    const [x, y] = inst.tiles?.[0] || [], meant = x == null ? null : H.actorAt(s, x, y), lf = id === "helpingHand";
    const thief = !lf && !barred(a, meant) ? taker(s, a, meant, reachOf(s, a, inst), H) : null, t = thief || meant;
    const n = barred(a, t) ? 0 : lf ? Math.min(handCap(s, a), missing(t, "lf"), spare(a)) : Math.min(inst.given ?? RULES.given[1], missing(t, "pf"), a.pf);
    if (n <= 0) { H.log(s, { kind: "act", actor: a.id, fizzled: true, text: `${inst.name} fizzles: ${barred(a, t) ? "there is no one left to receive it" : missing(t, lf ? "lf" : "pf") ? "there is nothing left to give" : `${t.name} has no need of it now`}.` }); return true; }
    (a.giftsGiven ||= {})[id] = used(a, id) + 1;
    let freed = ""; if (lf) freed = handOver(s, a, t, n, H); else { a.pf -= n; t.pf += n; }
    if (thief) { thief.status.decoy.uses -= 1; say(`${t.name} takes the ${n} ΦF ${a.name} meant for ${meant.name}.`, ["Manufactured Choice: the gift went to the wrong option, and the trick is spent."], t); return true; }
    say(`${a.name} gives ${t.name} ${n} ${lf ? "Life Force" : "ΦF"}.${freed}`, ["It came out of their own, and nothing is owed for it."], t);
    return true;
  }
  // The AI does not give yet (IV5 teaches it, R-20261213-68): 0 keeps a computer-run holder from throwing its own Life Force away.
  const aiValue = (s, a, cand) => (IDS.has(cand.ability) ? 0 : null);
  return { RULES, IDS, choices, target, resolve, aiValue, barred, missing };
});
