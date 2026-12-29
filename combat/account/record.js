"use strict";

(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("../law/crimes.js"));
  else root.ConceptCombatCourtRecord = factory(root.ConceptCombatCrimes);
})(typeof self !== "undefined" ? self : this, function ({ crimes }) {
  const grades = { unproven: 0, found: 1, witnessed: 2, sworn: 3, proven: 4 };
  const lawView = (law) => (law <= -3 ? "hunted" : law <= -2 ? "hostile" : law <= -1 ? "wary" : "clean");   // M2b (3.6): "The law's view of you: clean / wary / hostile / hunted"
  const HISTORY_LIMIT = 50;
  const knownCrime = (kind) => Object.hasOwn(crimes, kind);
  const signature = (entry) => JSON.stringify([entry.kind, entry.victim?.classId, entry.victim?.name, entry.real]);
  const isOpen = (entry) => !entry.absolved;
  // LI4: the warrant for running from the police (law/dispatch.js ranAway). It stays open until a court acquits or the sentence is served, tried or not.
  const ran = (entry) => entry.kind === "warrant" && (entry.fled === true || /^pursuit:/.test(entry.source || ""));   // the source: a run saved before the mark existed
  const fledWarrant = (record) => normalize(record).entries.find((entry) => isOpen(entry) && ran(entry)) || null;
  // Who the FBI comes for this battle (LI4, R-20261223-95): the open warrant, or null. `kind` is what the battle drew (modes/scenarios.js choose).
  // Plain and themed battles only, about two in three, so one in four of those is about one battle in six. Never two visits in a row.
  const FBI = { chance: 1 / 4, kinds: ["plain", "theme"], notTheme: ["heist"] };
  function fbiVisit(account, { seed = 0, kind = null, theme = null } = {}) {
    const warrant = fledWarrant(account.record), last = normalize(account.record).fbi, battles = account.battles || 0;
    if (!warrant || !FBI.kinds.includes(kind) || FBI.notTheme.includes(theme) || (last != null && battles - last <= 1)) return null;
    let h = 2166136261; for (const c of `${seed}:fbi:${battles}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
    return (h >>> 0) / 4294967296 < FBI.chance ? warrant : null;
  }
  const noteVisit = (account) => ({ ...account, record: { ...normalize(account.record), fbi: account.battles || 0 } });

  function normalize(saved) {
    // R-20261225-140: before LI4, fighting free and running again could leave two open flight rows.
    // Use the same fold for a loaded save and a fresh run. Repeats update in place, so array order need not be battle order.
    const entries = [];
    let flight = -1;
    for (const entry of Array.isArray(saved?.entries) ? saved.entries : []) {
      if (!entry || !knownCrime(entry.kind)) continue;
      if (ran(entry) && isOpen(entry)) {
        if (flight >= 0) {
          const prior = entries[flight];
          const first = (prior.firstBattle ?? prior.battle) <= (entry.firstBattle ?? entry.battle) ? prior : entry;
          const latest = prior.battle > entry.battle ? prior : entry;
          entries[flight] = { ...latest, id: first.id, firstBattle: first.firstBattle ?? first.battle, n: (prior.n || 1) + (entry.n || 1) };
          continue;
        }
        flight = entries.length;
      }
      entries.push(entry);
    }
    const closed = entries.filter((entry) => !isOpen(entry));
    const expired = new Set(closed.slice(0, Math.max(0, closed.length - HISTORY_LIMIT)));
    return {
      entries: entries.filter((entry) => !expired.has(entry)),
      seen: Number.isInteger(saved?.seen) ? saved.seen : 0,
      law: Number.isInteger(saved?.law) ? Math.min(0, saved.law) : 0,
      settledBattle: Number.isInteger(saved?.settledBattle) ? saved.settledBattle : null,
      ...(Number.isInteger(saved?.fbi) ? { fbi: saved.fbi } : {}),   // LI4: battles fought when the FBI last came
    };
  }

  function priors(record, limit = 1) {
    return normalize(record).entries.filter((entry) => isOpen(entry) && !entry.tried)
      .sort((a, b) => b.severity - a.severity || (grades[b.grade] ?? 0) - (grades[a.grade] ?? 0) || a.battle - b.battle)
      .slice(0, limit);
  }

  // A merged repeat retains its original id and the latest battle. A count of
  // rows would miss both a repeat and a new case that evicts the oldest one.
  function review(saved) {
    const record = normalize(saved);
    const latest = record.entries.reduce((n, e) => Number.isInteger(e.battle) ? Math.max(n, e.battle) : n, 0);
    const open = record.entries.filter(isOpen);
    const closed = record.entries.filter(e => !isOpen(e));
    return { record, latest, unread: latest > record.seen, open: open.filter(e => e.real !== false),
      alleged: open.filter(e => e.real === false), closed };
  }

  // A refund, lost level or court penalty releases the choice with its rank.
  function clearEarlyMantle(account) {
    if (!Object.hasOwn(account.perkChoices || {}, "earlyMantle")) return account;
    const perkChoices = { ...account.perkChoices };
    delete perkChoices.earlyMantle;
    return { ...account, perkChoices };
  }

  // The court and the Codex serve exactly the same jail. Level loss is
  // paid first. Extra feats come off the remaining stack without a refund.
  function serveJail(account, jailed, { stripLevels, unlocksUpTo, perkMenu }, date) {
    const worst = Math.max(...jailed.map((charge) => charge.severity));
    const jail = { levels: Math.min(3, worst - 1 + jailed.length - 1), feats: Math.min(3, worst - 1) };
    const before = account.level;
    const stripped = stripLevels(account, jail.levels, "jail", date);
    account = stripped.account;
    const stack = [...account.perkStack], perks = { ...account.perks }, forgotten = [];
    let seatPick = account.seatPick;
    for (let i = 0; i < jail.feats && stack.length; i++) {
      const perk = stack.pop();
      perks[perk] = Math.max(0, (perks[perk] || 0) - 1);
      if (perk === "paragonsSeat" && !perks[perk]) seatPick = undefined;
      forgotten.push(perkMenu[perk]?.name || perk);
    }
    account = { ...account, perks, perkStack: stack, seatPick };
    if (!perks.earlyMantle) account = clearEarlyMantle(account);
    account.unlocked = unlocksUpTo(account, account.level);
    return { account, jail, lost: before - account.level, forgotten, stripped: stripped.stripped };
  }

  // D9. Quoting the cost makes a candidate save. The caller has to confirm
  // before replacing the account, and can discard the quote at no cost.
  function turnIn(account, helpers, date = new Date().toISOString()) {
    const record = normalize(account.record);
    const open = record.entries.filter(isOpen);
    if (!open.length) return null;
    const severity = e => Number.isInteger(e.severity) ? e.severity : crimes[e.kind] ?? 1;
    const jailed = open.map(e => ({ severity: severity(e) })).filter(c => c.severity >= 2);
    const result = jailed.length ? serveJail(account, jailed, helpers, date)
      : { account, jail: null, lost: 0, forgotten: [], stripped: [] };
    // Voluntary service is not a trial. Preserve both prior verdicts and untried allegations.
    record.entries = record.entries.map(e => !isOpen(e) ? e : { ...e,
      absolved: { how: "punished", sentence: severity(e) >= 2 ? "jail" : "surrender", battle: account.battles, date } });
    record.law = Math.min(0, record.law + 1);
    return { ...result, count: open.length, account: { ...result.account, record: normalize(record) } };
  }

  function settle(account, state, { stripLevels, unlocksUpTo, perkMenu }, { test = false, practice = false, date = new Date().toISOString() } = {}) {
    if (test || practice || !state.outcome) return { account, lines: [] };
    const record = normalize(account.record), battle = account.battles;
    if (record.settledBattle === battle) return { account, lines: [] };
    const cls = state.cls || {};
    const actors = state.actors || {};
    const victim = (id) => actors[id] ? { classId: actors[id].character || null, name: actors[id].name } : null;
    const batch = [];
    function add(kind, { by, source, severity = crimes[kind], grade = "witnessed", real = true } = {}) {
      const entry = { id: `court-${battle}-${batch.length + 1}`, kind, severity, real, grade, battle, date,
        victim: victim(by), source: source || null, verdict: null, tried: false, absolved: null, n: 1 };
      batch.push(entry);
      return entry;
    }
    function resolve(entry, verdict, sentence) {
      entry.tried = true;
      entry.verdict = verdict;
      if (verdict === "acquitted" || sentence) entry.absolved = { how: verdict === "acquitted" ? "acquitted" : "punished", sentence: sentence || null, battle, date };
    }

    const breaches = cls.courtBreaches || Object.entries(cls.lawEvidence?.player || {}).flatMap(([by, entries]) =>
      entries.map((entry) => ({ ...entry, by })));
    record.entries = record.entries.map((entry) => ({ ...entry }));
    const bySource = new Map(record.entries.filter((entry) => isOpen(entry) && (!entry.tried || ran(entry)))   // a warrant somebody fought their way out of can be heard again
      .map((entry) => [`prior:${entry.id}`, entry]));
    for (const breach of breaches) {
      const entry = add("statuteBreach", { by: breach.by, source: breach.courtKey, grade: breach.grade });
      if (breach.courtKey) bySource.set(breach.courtKey, entry);
      if (breach.disposition === "acquitted") resolve(entry, "acquitted");
      if (breach.disposition === "punished") resolve(entry, "guilty", breach.sentence || "Judgment");
    }

    for (const warrant of cls.warrants || []) {
      if (warrant.target !== "player") continue;
      const matched = breaches.filter((breach) => breach.by === warrant.by);
      const entry = add("warrant", { by: warrant.by, source: warrant.courtKey, grade: matched.length || warrant.fled ? "witnessed" : "unproven", real: matched.length > 0 || !!warrant.fled });   // fled: the police watched them run (pursuit)
      if (warrant.fled) entry.fled = true;
      if (warrant.courtKey) bySource.set(warrant.courtKey, entry);
      if (warrant.disposition === "acquitted") resolve(entry, "acquitted");
      if (warrant.disposition === "punished") resolve(entry, "guilty", warrant.sentence || "Judgment");
    }

    for (const testimony of cls.testimony || []) {
      if (testimony.landed || (testimony.target !== "player" && testimony.subject !== "player")) continue;
      const source = testimony.courtKey || `testimony:${testimony.round ?? 0}:${testimony.ability || "act"}`;
      const entry = add("testimony", { by: testimony.by, source, real: false, grade: "unproven" });
      bySource.set(source, entry);
    }

    for (const contempt of state.trial?.contempt || []) {
      if (contempt.who === "player") add("contempt", { by: state.trial.invokerId });
    }
    for (const harm of cls.civilianHarm || []) {
      add(harm.killed ? "civilianKilling" : harm.targeted ? "civilianAttack" : "civilianCollateral", { by: harm.targetId });
    }
    const ledgers = (state.trialLedger || []).slice();
    if (state.trial?.awaitingJudgment && state.trial.accusedId === "player" && !ledgers.some((d) => d.accused === "player" && d.judgment)) {   // M2b rework: an unanswered guilty verdict at battle end resolves as fought (cannot escape consequences)
      const tr = state.trial;
      const recordCounts = (tr.t?.verdicts?.counts || []).map((verdict) => {
        const count = tr.t?.counts?.find((entry) => entry.id === verdict.count);
        return { source: count?.courtKey, real: count?.ledgerAct !== false, grade: count?.grade || "unproven",
          severity: count?.severity ?? verdict.severity ?? 1, verdict: verdict.verdict, how: verdict.how, sentence: null };
      });
      ledgers.push({ accused: tr.accusedId, by: tr.invokerId,
        verdicts: tr.t?.verdicts?.counts?.map((v) => `${v.count}:${v.verdict}`) || [],
        round: state.round, recordCounts, swordDispelled: false, judgment: "fought",
        ...(tr.t?.vouch ? { vouch: { ...tr.t.vouch } } : {}) });
    }
    for (const docket of ledgers) {   // M2b (1.3): fighting your way out writes a real, serious resistedJudgment entry
      if (docket.accused !== "player" || docket.judgment !== "fought") continue;
      add("resistedJudgment", { by: null, source: `trial:${docket.round ?? battle}`, grade: "witnessed", real: true });
    }

    const lines = [];
    for (const docket of ledgers) {
      if (docket.accused !== "player") continue;
      const charges = docket.recordCounts || [];
      const acceptedSword = docket.judgment === "accepted" && (docket.swordSentenced ?? charges.some((charge) => charge.verdict === "guilty" && charge.how === "sword"));   // M2b (3.5): only an accepted death sentence (actual Sword sentence) erases
      const caught = docket.judgment === "fought" && !!state.actors?.[docket.accused]?.defeated;   // M2b (1.3): caught after fighting out — the sentences apply after all, but the erase does not
      const jailed = charges.filter((charge) => charge.verdict === "guilty" && charge.severity >= 2 && charge.sentence !== "sword" && !docket.swordDispelled);
      if (docket.judgment === "fought" && !caught) for (let i = jailed.length - 1; i >= 0; i--) {   // fought free: nothing was applied, so the charges stay open
        if (!jailed[i].sentence) jailed.splice(i, 1);
      }
      if (acceptedSword) {   // M2b (3.5): the erase replaces jail — it is total, served at battle end whether the Sword killed, was dodged, or was dispelled
        account = stripLevels(account, (account.level || 1) - 1, "death sentence", date).account;
        account = clearEarlyMantle({ ...account, perks: {}, perkStack: [], seatPick: undefined });
        account.unlocked = unlocksUpTo(account, account.level);
        lines.push("Sentenced to death. Every level and every feat is gone.");
      }
      if (jailed.length && !acceptedSword) {
        const served = serveJail(account, jailed, { stripLevels, unlocksUpTo, perkMenu }, date);
        account = served.account;
        lines.push(`Jail. ${served.lost} levels lost. Feats forgotten: ${served.forgotten.join(", ") || "none"}. Prison wears a person down.`);
      }
      const guilty = [];
      for (const charge of charges) {
        let entry = bySource.get(charge.source);
        if (!entry && !charge.real) entry = add("testimony", { by: docket.by, source: charge.source, grade: charge.grade, real: false });
        const verdict = charge.verdict === "innocent" ? "acquitted" : "guilty";
        const sentence = verdict === "guilty" && acceptedSword ? "death" : jailed.includes(charge) ? "jail" : charge.sentence;
        if (entry) resolve(entry, verdict, sentence);
        if (verdict === "guilty") guilty.push({ ...charge, real: entry?.real ?? charge.real, entry, sentence });
      }
      if (guilty.some((charge) => !charge.real || !charge.entry)) {
        const worst = guilty.reduce((first, next) => next.severity > first.severity ? next : first);
        const conviction = add("conviction", { by: docket.by, source: worst.source, grade: worst.grade,
          real: guilty.some((charge) => charge.real), severity: worst.severity });
        resolve(conviction, "guilty", guilty.every((charge) => charge.sentence) ? worst.sentence : null);
      }
    }

    let lawDelta = 0;   // M2b (3.6): standing with the law moves only on the judgment choice — up on accept (never above 0), down on a fight-out
    for (const docket of ledgers) {
      if (docket.accused !== "player" || !docket.judgment) continue;
      lawDelta += docket.judgment === "accepted" ? 1 : docket.judgment === "fought" ? -1 : 0;
    }
    if (lawDelta) record.law = Math.min(0, (record.law || 0) + lawDelta);

    const entries = record.entries.slice();
    for (const entry of batch) {
      if (ran(entry) && isOpen(entry)) { entries.push(entry); continue; }   // normalize below folds open flights across verdicts
      const index = entries.findIndex((old) => ran(old) === ran(entry) && old.tried === entry.tried && old.verdict === entry.verdict && old.severity === entry.severity &&
        (isOpen(old) && isOpen(entry) || old.battle === entry.battle && old.absolved?.how === entry.absolved?.how && old.absolved?.sentence === entry.absolved?.sentence) && signature(old) === signature(entry));
      if (index < 0) entries.push(entry);
      else {
        const prior = entries[index];
        entries[index] = { ...entry, id: prior.id, firstBattle: prior.firstBattle ?? prior.battle, n: (prior.n || 1) + 1, grade: (grades[entry.grade] ?? 0) > (grades[prior.grade] ?? 0) ? entry.grade : prior.grade };
      }
    }
    record.entries = entries;
    record.settledBattle = battle;
    return { account: { ...account, record: normalize(record) }, lines };
  }

  return { clearEarlyMantle, FBI, fledWarrant, fbiVisit, noteVisit, normalize, priors, settle, lawView, review, turnIn };
});
