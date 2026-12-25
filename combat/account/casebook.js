"use strict";
// The casebook (Investigate I5a; claude-investigate-spec section 12.3 and 12.3a; R-20261122-52): open cases against ENEMY
// CLASSES, kept on the account. The court record (account/record.js) keeps crimes against you; this keeps crimes by the
// classes you fight, and both read one crime table (law/crimes.js).
//   account.cases = { open: { [classId]: Case }, closed: [Case], convicted: { [classId]: { battle, verdict } } }
//   Case  = { classId, name, opened, lastSeen, seq, crimes: [Crime], closed?: { verdict, battle } }   (seq: crimes ever filed, so an id never repeats)
//   Crime = { id, kind, severity, grade, round, battle, delivery, who }   (who: the offender's name, so a carried crime finds them again; I5c)
// Rules:
// - A crime never fades (Mala, 2026-11-07, Magistrate D8): nothing here reads the battle clock to close anything. A crime is
//   absolved only by an acquittal, a guilty verdict with its sentence, or the Ordeal (the river judges either way).
// - Evidence upgrades a crime's grade; it never closes one.
// - Severity: law/crimes.js, then the trial's MARK_SEV for kinds outside it (law/trial.js), else 1.
// - Bounded: at most 3 crimes a case (the courtroom's maxCounts; the most severe kept, then the firmest grade, then the
//   oldest), one case per enemy class, no cap on open cases (Decision 20, R-20261122-50), closed list 30.
// Pure: every account function takes an account and returns a new one. Callers: account.js createAccount and deserialize
// (normalize); ui.js battle start (carryInto, the one writer of battle state here; I5c) and ui.js finish, inside !testBattle()
// (settle, which reads the trial ledger and files what is left; I5b, I5c).
// - Carried counts (I5c, 12.3 "A case carries forward", 12.5; R-20261130-18): at battle start each open case whose class is on a foe
//   side puts its crimes (at most 3) on ONE unit of that class, the offender by name when several share the class, else the first
//   in turn order. They enter the battle's own breach record (s.cls.lawEvidence and lawLedger under the player), graded as
//   stored, so the courtroom, Judgment, the Ordeal and dispatch charge them like any breach. At battle end a carried crime the
//   trial acquitted, or found guilty and sentenced, or that Judgment or the Ordeal served, is absolved; the rest stay open.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("../law/crimes.js"), require("../law/trial.js"));
  else root.ConceptCombatCasebook = factory(root.ConceptCombatCrimes, root.ConceptCombatTrial);
})(typeof self !== "undefined" ? self : this, function (Crimes, Trial) {
  const MAX_CRIMES = 3, CLOSED_LIMIT = 30;
  const GRADES = { unproven: 0, found: 1, witnessed: 2, sworn: 3, proven: 4 };   // the court record's order (account/record.js grades)
  const CLOSES = ["acquitted", "guilty", "ordeal"];
  const nat = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
  const str = (v) => (typeof v === "string" ? v : "");
  const obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : null);
  const table = () => (Crimes && Crimes.crimes) || {};

  function severityOf(kind) {
    const c = table()[kind];
    if (Number.isFinite(c)) return c;
    const m = Trial && Trial.MARK_SEV && Trial.MARK_SEV[kind];
    return Number.isFinite(m) ? m : 1;
  }
  const gradeOf = (g) => (Object.hasOwn(GRADES, g) ? g : "unproven");
  // Most severe first, then the firmest grade, then the oldest.
  const rank = (a, b) => b.severity - a.severity || GRADES[b.grade] - GRADES[a.grade] || a.battle - b.battle || a.round - b.round;

  function cleanCrime(c) {
    if (!obj(c) || !str(c.id) || !str(c.kind)) return null;
    return { id: c.id, kind: c.kind, severity: Number.isFinite(c.severity) ? c.severity : severityOf(c.kind), grade: gradeOf(c.grade),
      round: nat(c.round), battle: nat(c.battle), delivery: str(c.delivery) || null, who: str(c.who) || null };
  }
  function cleanCase(k, classId) {
    if (!obj(k)) return null;
    const crimes = (Array.isArray(k.crimes) ? k.crimes : []).map(cleanCrime).filter(Boolean).sort(rank).slice(0, MAX_CRIMES);
    const out = { classId: str(k.classId) || classId, name: str(k.name) || classId, opened: nat(k.opened), lastSeen: nat(k.lastSeen), seq: Math.max(nat(k.seq), crimes.length), crimes };
    if (obj(k.closed) && CLOSES.includes(k.closed.verdict)) out.closed = { verdict: k.closed.verdict, battle: nat(k.closed.battle) };
    return out;
  }
  // Old saves have no `cases`; a damaged one keeps what is sound. Idempotent.
  function normalize(saved) {
    const s = obj(saved) || {}, open = {}, convicted = {};
    for (const [id, k] of Object.entries(obj(s.open) || {})) { const c = cleanCase(k, id); if (c && c.crimes.length) open[id] = c; }
    const closed = (Array.isArray(s.closed) ? s.closed : []).map((k) => cleanCase(k, str(k && k.classId))).filter((k) => k && k.classId && k.closed).slice(0, CLOSED_LIMIT);
    for (const [id, v] of Object.entries(obj(s.convicted) || {})) if (obj(v)) convicted[id] = { battle: nat(v.battle), verdict: str(v.verdict) || "guilty" };
    return { open, closed, convicted };
  }
  const casesOf = (account) => normalize(account && account.cases);
  const withCases = (account, cases) => ({ ...account, cases });

  // Open a case, or add to it (12.3, 12.5 Refresh): new crimes append, the case keeps its three most severe, lastSeen updates.
  //   report = { classId, name, battle, crimes: [{ kind, grade, round, delivery }] }
  function file(account, report) {
    const r = obj(report), classId = r && str(r.classId);
    if (!classId) return { account, ok: false, why: "No class to charge." };
    const cases = casesOf(account), battle = nat(r.battle), was = cases.open[classId];
    const seq0 = was ? was.seq : 0;
    const fresh = (Array.isArray(r.crimes) ? r.crimes : []).filter((c) => obj(c) && str(c.kind)).map((c, i) => ({ id: `${classId}-${seq0 + i + 1}`,
      kind: c.kind, severity: severityOf(c.kind), grade: gradeOf(c.grade), round: nat(c.round), battle, delivery: str(c.delivery) || null, who: str(c.who) || null }));
    if (!fresh.length) return { account, ok: false, why: "No crime to file." };
    const k = was ? { ...was, lastSeen: battle, seq: seq0 + fresh.length, crimes: [...was.crimes, ...fresh].sort(rank).slice(0, MAX_CRIMES) }
      : { classId, name: str(r.name) || classId, opened: battle, lastSeen: battle, seq: fresh.length, crimes: fresh.sort(rank).slice(0, MAX_CRIMES) };
    return { account: withCases(account, { ...cases, open: { ...cases.open, [classId]: k } }), ok: true };
  }
  // Evidence upgrades a crime's grade (12.3a); it never lowers one, and it never closes a case.
  function upgrade(account, classId, crimeId, grade) {
    const cases = casesOf(account), k = cases.open[classId], c = k && k.crimes.find((x) => x.id === crimeId);
    if (!c) return { account, ok: false, why: "No such open crime." };
    if (!Object.hasOwn(GRADES, grade) || GRADES[grade] <= GRADES[c.grade]) return { account, ok: false, why: "That would not firm it up." };
    const next = { ...k, crimes: k.crimes.map((x) => (x.id === crimeId ? { ...x, grade } : x)).sort(rank) };
    return { account: withCases(account, { ...cases, open: { ...cases.open, [classId]: next } }), ok: true };
  }
  // A verdict (12.3a, 12.10). An acquittal, a guilty verdict WITH its sentence, or the Ordeal absolves the crimes it tried
  // (all of them when `crimes` is not given); a guilty verdict without a sentence absolves nothing. A case with no crime left
  // moves to closed (newest first, 30 kept). A guilty verdict with its sentence is a conviction (12.3: "which 12.10 calls a
  // conviction") and files one for that class; a bare guilty verdict files none.
  //   verdict = { verdict: "acquitted" | "guilty" | "ordeal", sentence?, battle, crimes?: [crimeIds] }
  function decide(account, classId, verdict) {
    const v = obj(verdict) || {}, cases = casesOf(account), k = cases.open[classId];
    if (!CLOSES.includes(v.verdict)) return { account, ok: false, why: "Not a verdict." };
    const battle = nat(v.battle);
    const convicted = v.verdict === "guilty" && str(v.sentence) ? { ...cases.convicted, [classId]: { battle, verdict: "guilty" } } : cases.convicted;
    if (!k) return { account: withCases(account, { ...cases, convicted }), ok: true, closed: false };
    const absolves = v.verdict !== "guilty" || !!str(v.sentence);
    const tried = Array.isArray(v.crimes) ? new Set(v.crimes) : null;
    const left = absolves ? k.crimes.filter((c) => tried && !tried.has(c.id)) : k.crimes;
    const open = { ...cases.open };
    let closed = cases.closed, done = false;
    if (left.length) open[classId] = { ...k, crimes: left };
    else { delete open[classId]; closed = [{ ...k, closed: { verdict: v.verdict, battle } }, ...closed].slice(0, CLOSED_LIMIT); done = true; }
    return { account: withCases(account, { open, closed, convicted }), ok: true, closed: done };
  }
  // The crimes a finished battle leaves for the casebook (12.3a "which crimes reach a case today": statute breaches, the only
  // crimes recorded as lawEvidence). One report per enemy class whose unit breached a statute owned by the player's side and
  // was not judged this battle (a verdict clears that unit's lawEvidence: law/law.js served). A breach graded "proven" is not
  // kept in lawEvidence (law.js beforeAbility), so it never reaches a case here. Pure read; the caller files them. Each
  // report carries `battle` (the account's battle count the caller passes), which file() stamps on the case and its crimes.
  // Who can be a case follows the victory ledger, the spec's precedent for class keys (account.js beatenIn): a real class
  // on a foe side, never a summon, companion, beast, monster, dream or wild thing, or a communed unit; named by the class.
  const foeSide = (state, a) => ["enemy", "posthuman"].includes(a.side) || (state.mode === "melee" && a.side !== "player" && a.side !== "civilian" && a.side !== "bystander");
  const chargeable = (state, u, characters) => !!u && !!characters[u.character] && foeSide(state, u) && !(u.summon || u.summonBinding || u.companion || u.beast || u.monster || u.dream || u.wild || u.communed || u.clone || u.mirrorOf);
  // A count's verdict absolves its crime (12.3a): an acquittal, a guilty verdict carried out with its sentence, or the river's
  // (the accused who did not come up was judged; law/trial.js ordeal-fallen). A guilty verdict whose sentence was fought absolves nothing.
  const acquits = (c) => c.verdict === "innocent" || c.verdict === "acquitted";   // the trial writes "innocent" (law/trial.js endTrial); the record calls it acquitted
  const absolves = (c) => acquits(c) || (c.verdict === "guilty" && (!!c.sentence || c.how === "ordeal-fallen"));
  // 12.3 "no verdict this battle": a unit whose trial absolved every count it heard leaves nothing new for a case.
  const triedClean = (state, accusedId) => ((state && state.trialLedger) || []).some((t) => t.accused === accusedId && (t.recordCounts || []).length && t.recordCounts.every(absolves));
  function fromBattle(state, battle = 0, characters = {}) {
    const actors = (state && state.actors) || {}, ev = (state && state.cls && state.cls.lawEvidence) || {}, byClass = {};
    for (const [accusedId, byOwner] of Object.entries(ev)) {
      const u = actors[accusedId];
      if (!chargeable(state, u, characters) || triedClean(state, accusedId)) continue;
      for (const [ownerId, entries] of Object.entries(obj(byOwner) || {})) {
        if (!actors[ownerId] || actors[ownerId].side !== "player") continue;
        for (const e of Array.isArray(entries) ? entries : []) {
          if (e && e.carried) continue;   // I5c: a carried crime is already in its case; settle() decides it
          const r = (byClass[u.character] ||= { classId: u.character, name: characters[u.character].name || u.name || u.character, battle: nat(battle), crimes: [] });
          r.crimes.push({ kind: "statuteBreach", grade: gradeOf(e && e.grade), round: nat(e && e.round), delivery: str(e && e.delivery) || null, who: str(u.name) || null });
        }
      }
    }
    return Object.values(byClass);
  }
  // Battle start (I5c): carry each open case onto one unit of its class. Writes s.cls.lawEvidence[unit][player] and
  // s.cls.lawLedger[unit][player]; returns one line per case carried: { classId, name, unitId, n }.
  function carryInto(state, account, characters = {}) {
    const cases = casesOf(account), out = [], actors = (state && state.actors) || {};
    if (!actors.player) return out;
    const order = [...new Set([...(state.order || []), ...Object.keys(actors)])];
    for (const k of Object.values(cases.open)) {
      const units = order.map((id) => actors[id]).filter((u) => u && !u.defeated && u.character === k.classId && chargeable(state, u, characters));
      if (!units.length || !k.crimes.length) continue;
      const names = new Set(k.crimes.map((c) => c.who).filter(Boolean)), u = units.find((x) => names.has(x.name)) || units[0];
      const cls = (state.cls ||= {}), list = (((cls.lawEvidence ||= {})[u.id] ||= {}).player ||= []), L = ((cls.lawLedger ||= {})[u.id] ||= {});
      for (const c of k.crimes.slice(0, MAX_CRIMES)) {
        list.unshift({ round: 0, grade: c.grade, severity: c.severity, delivery: c.delivery, courtKey: `case:${c.id}`, carried: { classId: k.classId, crime: c.id } });
        L.player = (L.player || 0) + 1;
      }
      out.push({ classId: k.classId, name: k.name, unitId: u.id, n: Math.min(MAX_CRIMES, k.crimes.length) });
    }
    return out;
  }
  // Battle end (I5b, I5c): decide the carried crimes, mark the cases met, then file what is new.
  // Returns { account, lines, closed } (the reward lines the battle report shows; how many cases closed, for the board's case job).
  function settle(account, state, battle = 0, characters = {}) {
    let acct = account, closed = 0; const lines = [], b = nat(battle), cls = (state && state.cls) || {};
    const carriedNow = new Set();   // crime ids still in the battle record (not served)
    for (const byOwner of Object.values(cls.lawEvidence || {})) for (const e of (obj(byOwner) || {}).player || []) if (e && e.carried) carriedNow.add(e.carried.crime);
    const verdicts = {};   // classId -> { verdictKey -> { verdict, sentence, crimes: [] } }
    const decided = new Set();   // a crime is absolved once: the first verdict on it stands (a trial before any Judgment, since Judgment empties the record the trial reads)
    const put = (classId, verdict, sentence, crime) => { if (decided.has(crime)) return; decided.add(crime); const g = ((verdicts[classId] ||= {})[`${verdict}|${sentence || ""}`] ||= { verdict, sentence, crimes: [] }); if (!g.crimes.includes(crime)) g.crimes.push(crime); };
    const classOfCrime = (id) => { for (const k of Object.values(casesOf(acct).open)) if (k.crimes.some((c) => c.id === id)) return k.classId; return null; };
    for (const t of (state && state.trialLedger) || []) for (const c of t.recordCounts || []) {
      const m = /^case:(.+)$/.exec(str(c.source)); if (!m || !absolves(c)) continue;
      const classId = classOfCrime(m[1]); if (!classId) continue;
      if (acquits(c)) put(classId, "acquitted", null, m[1]);
      else if (c.how === "ordeal-fallen" && !c.sentence) put(classId, "ordeal", null, m[1]);
      else put(classId, "guilty", c.sentence, m[1]);
    }
    for (const sv of cls.caseServed || []) for (const id of sv.crimes || []) {   // law/law.js served: Judgment of the Gods (a sentence) or the Ordeal of the River
      const classId = classOfCrime(id); if (!classId) continue;
      if (sv.how === "judgment") put(classId, "guilty", "Judgment of the Gods", id); else put(classId, "ordeal", null, id);
    }
    for (const [classId, groups] of Object.entries(verdicts)) {
      const name = (casesOf(acct).open[classId] || {}).name || classId; let closedBy = null, struck = 0;
      for (const g of Object.values(groups)) { const d = decide(acct, classId, { verdict: g.verdict, sentence: g.sentence || undefined, battle: b, crimes: g.crimes }); acct = d.account; struck += g.crimes.length; if (d.closed) { closedBy = g.verdict; closed += 1; } }
      lines.push(closedBy ? `The court closes its case on ${name}: ${closedBy === "ordeal" ? "the Ordeal" : closedBy === "acquitted" ? "acquitted" : "convicted"}.` : `The court strikes ${struck} count${struck === 1 ? "" : "s"} from its case on ${name}.`);
    }
    for (const k of Object.values(casesOf(acct).open)) if (k.crimes.some((c) => carriedNow.has(c.id))) {   // still open and met this battle: lastSeen (12.5). Evidence that firms a carried crime up is I5e's
      const cs = casesOf(acct); acct = withCases(acct, { ...cs, open: { ...cs.open, [k.classId]: { ...k, lastSeen: b } } });
    }
    for (const r of fromBattle(state, b, characters)) {
      const f = file(acct, r); acct = f.account;
      if (f.ok) lines.push(`The court opens a case: ${r.name}, ${r.crimes.length} crime${r.crimes.length === 1 ? "" : "s"} · awaits a verdict.`);
    }
    return { account: acct, lines, closed };
  }
  // How many open cases a finished battle closes: a dry run of settle, which is pure. ui.js finish asks before the battle is paid, so the board's case job is paid with it (QB2).
  const closing = (account, state, battle, characters) => settle(account, state, battle, characters).closed;
  return { MAX_CRIMES, CLOSED_LIMIT, severityOf, normalize, file, upgrade, decide, fromBattle, carryInto, settle, closing };
});
