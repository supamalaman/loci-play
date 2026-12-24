"use strict";
// The Christmas fight (muse-christmas-villains-daughter-spec CVD1; numbers in bosses/boss-data.js `bosses.christmasVillain`).
// He bills whoever holds the most; a debt adds to the next hit that hurts its debtor. His daughter takes one attack a round
// for him until he falls. s.christmas.villainFellFirst keeps the order they fell in: null, then true or false, never changed
// after. Only a real encounter carries s.christmas, so a test battle or a sim has no order to keep (the talk reads it, CVD2).
// A part of the Concept Combat engine: engine.js installs it with the host object H.
(function (root, install) {
  if (typeof module === "object" && module.exports) module.exports = install;
  else (root.ConceptCombatEngineParts = root.ConceptCombatEngineParts || {}).christmas = install;
})(typeof self !== "undefined" ? self : this, function install(H) {
  return (function () {
    const { C, Parley, bossRules, dist, log } = H;
    const BOSS = "christmasVillain", DAUGHTER = "christmas_daughter", ID = (k) => `boss_${BOSS}_${k}`;
    const row = () => bossRules?.data?.bosses?.[BOSS];
    if (C.characters[`boss-${BOSS}`] && row()) {   // his character stays in the shared tables once any engine has loaded the bosses; this one may have no boss rules
      C.characters[`boss-${BOSS}`].subfaction = row().crew;
      C.characters[`boss-${BOSS}`].traits = ["toymaker"];   // beside whatever he is dealt (engine/christmas-toys.js, CVD1t)
      C.abilities[ID("lateFees")].target = "self";   // an aura: he names nobody, everyone beside his body pays
    }
    // What she says in the fight, Mala's approved lines letter for letter (R-20261219-46), each once and only in the real meeting.
    const SAYS = {
      begins: "You could still leave. I'd look the other way.",
      stepsIn: "Fine. Me, then.",
      barbedGift: "Go on, open it. Everyone always opens it.",
      nightmareBeforeChristmas: "Not a creature was stirring. Let's fix that.",
      heFell: "...Papa?",
      sheFell: "There, Papa. Now we're even.",
    };
    const up = (u) => !!u && !u.defeated && !u.escaped && !u.notArrived;
    const fromBody = (s, x, y, v) => dist(s, x, y, Math.max(v.x, Math.min(x, v.x + (v.size?.w || 1) - 1)), Math.max(v.y, Math.min(y, v.y + (v.size?.h || 1) - 1)));   // he is two tiles wide: measure from the nearest of them
    const find = (s, test) => Object.values(s.actors || {}).find(test) || null;

    const Christmas = {
      is: (u) => !!u && u.boss === BOSS,
      isDaughter: (u) => !!u && u.character === DAUGHTER,
      villain: (s) => find(s, Christmas.is),
      daughter: (s) => find(s, Christmas.isDaughter),

      // A "quote" is spoken as written (dialogue/combat-voice.js). last: she says it as she falls.
      tells(s, d, key, last = false) {
        const told = s.christmas?.told || [];
        if (!s.christmas || !d || !SAYS[key] || told.includes(key)) return;
        s.christmas.told = [...told, key];
        log(s, { kind: "quote", actor: d.id, quote: SAYS[key], ...(last ? { last: true } : {}), ...(key === "begins" ? { greets: true } : {}), text: `${d.name}: “${SAYS[key]}”` });
      },
      // damage.js, when a hit moves onto someone else: the first she takes for him.
      steps(s, aimed, u) { if (Christmas.is(aimed) && Christmas.isDaughter(u) && !s.preview) Christmas.tells(s, u, "stepsIn"); },

      // ── debts: one to a fighter, u.status.christmasDebt = { by, amount } ──
      owes: (u) => u?.status?.christmasDebt?.amount || 0,
      mark(s, by, u) {
        const debt = row().debt.mark;
        u.status.christmasDebt = { by: by.id, amount: debt };
        const text = Christmas.canBreak(u, by)
          ? `${by.name} bills ${u.name} for ${debt} extra damage. Cycle Breaker may cancel it.`
          : `${by.name} bills ${u.name}: the next hit that hurts them costs ${debt} more.`;
        log(s, { kind: "effect", actor: by.id, target: u.id, debt, text });
      },
      deepen(s, by, u) {
        const D = row().debt, was = Christmas.owes(u);
        if (!was) { Christmas.mark(s, by, u); return; }
        const now = Math.min(D.cap, was + D.deepen);
        u.status.christmasDebt = { by: by.id, amount: now };
        log(s, { kind: "effect", actor: by.id, target: u.id, debt: now, text: now > was ? `${u.name}'s debt grows to ${now}.` : `${u.name}'s debt stays at ${now}, the most he can charge.` });
      },
      // One battle counter shared by Invoice and the Tallyman's maturing loans. Only the player carries account ranks.
      canBreak(u, lender) {
        const rank = Math.min(2, Math.floor(u.perkMods?.ranks?.cycleBreaker || 0));
        return !!lender && lender.side !== u.side && (u.cycleBreakerUsed || 0) < rank;
      },
      spendBreak(u) { u.cycleBreakerUsed = (u.cycleBreakerUsed || 0) + 1; },
      // damage.js, once a hit is sure to hurt: what the debt adds. Late Fees raises a debt, so its own hit never settles one.
      collect(s, u, inst, notes) {
        const owed = Christmas.owes(u);
        if (!owed || inst?.ability === ID("lateFees")) return null;
        const by = s.actors[u.status.christmasDebt.by];
        // Leave the bill on the player until the hit lands. Shared Burden can still send every point to a carrier.
        if (Christmas.is(by) && Christmas.canBreak(u, by)) return { add: 0, spared: true, gold: !!u.form?.golden };
        u.status.christmasDebt = null;
        notes.push(Christmas.due(owed));
        return { add: owed };
      },
      spare(u, lost, notes) {
        if (!(lost > 0)) return;
        Christmas.spendBreak(u);
        u.status.christmasDebt = null;
        notes.push("Cycle Breaker ignores the Christmas Villain’s debt. No extra damage.");
      },
      due: (owed) => `The debt comes due: +${owed}.`,
      // damage.js, after the effects that leave a fighter at 1 LF: a hit that ended up taking nothing settles nothing.
      refund(u, debt, dmg, notes) {
        if (!debt || dmg > 0 || u.status.christmasDebt) return;
        u.status.christmasDebt = debt;
        const at = notes.indexOf(Christmas.due(debt.amount)); if (at >= 0) notes.splice(at, 1);
      },
      // resolve.js: before his technique lands, remember where the log stood; after it, bill whoever it hurt.
      before(s, a, inst) {
        if (Christmas.isDaughter(a)) Christmas.tells(s, a, inst.ability);
        if (Christmas.is(a) && (inst.ability === ID("invoice") || inst.ability === ID("lateFees"))) s.christmasMark = s.log.length;
      },
      after(s, a, inst) {
        if (Christmas.isDaughter(a) && inst.ability === "nightmareBeforeChristmas") { Christmas.litter(s, a); return; }
        if (!Christmas.is(a) || s.christmasMark == null) return;
        const hurt = new Set(s.log.slice(s.christmasMark).filter((e) => e.kind === "damage" && e.actor === a.id && e.ability === inst.ability && e.amount > 0).map((e) => e.target));
        delete s.christmasMark;
        if (!up(a)) return;
        for (const id of hurt) { const u = s.actors[id]; if (up(u)) (inst.ability === ID("invoice") ? Christmas.mark : Christmas.deepen)(s, a, u); }
      },

      // ── her burning paper: open tiles within reach of her, nearest a foe first ──
      litter(s, a) {
        const P = C.rules.christmas.paper, foes = Object.values(s.actors).filter((u) => up(u) && u.side !== a.side), spots = [];
        if (!up(a) || !foes.length) return;
        for (let y = a.y - P.radius; y <= a.y + P.radius; y++) for (let x = a.x - P.radius; x <= a.x + P.radius; x++) {
          if (!H.inside(s, x, y) || H.actorAt(s, x, y) || H.waterAt(s, x, y) || dist(s, a.x, a.y, x, y) > P.radius) continue;
          spots.push([x, y, Math.min(...foes.map((u) => dist(s, u.x, u.y, x, y)))]);
        }
        spots.sort((p, q) => p[2] - q[2] || p[1] - q[1] || p[0] - q[0]);
        const lit = [];
        for (const [x, y] of spots) { if (lit.length >= P.tiles) break; if (H.seedThorn(s, a, x, y, { dmg: P.damage, duration: P.turns, label: P.label })) lit.push([x, y]); }
        if (lit.length) log(s, { kind: "effect", actor: a.id, tiles: lit, text: `Burning paper settles on ${lit.length} tile${lit.length === 1 ? "" : "s"}.`, why: [`Entering one deals ${P.damage}. It burns for ${P.turns} of her turns.`] });
      },

      // ── her guard: one single-target attack a round on him lands on her, while both stand together ──
      guards(s, d, v) { return up(d) && up(v) && d.side === v.side && !d.routed && !d.persuaded && !d.husk && !d.status?.buried && !(d.standDownUntil >= s.round); },
      // Allies leave her alone while he stands and while she can still be talked down (R-20261219-43). The player may attack and still change their mind.
      leaves(s, a) {
        const own = a && (a.id === "player" || a.soulOf === "player") && !s.christmas?.playerSpares;   // playerSpares: only the sim sets it, for a player who goes for him first (sims/pieces/christmas-pair.mjs)
        const d = a && !own && a.side === "player" ? Christmas.daughter(s) : null;
        return !!d && up(d) && d.side !== a.side && !!Christmas.villain(s) && (!s.christmasVillainDown || Christmas.talkOpen(s));   // read between blows, as the order is: one wide blow that fells him does not go on to her
      },
      // The blows nobody chooses: an ally's Overwatch, ambush, opportunity swing or returned hit passes her by too.
      // Nor do father, daughter and the toys on their side hurt each other, whatever their areas cover.
      family(a, u) {
        if (!a || !u || a.id === u.id) return false;
        if (a.toy || u.toy) return a.side === u.side && [a, u].every((x) => Christmas.is(x) || Christmas.isDaughter(x) || x.toy);
        return (Christmas.is(a) && Christmas.isDaughter(u)) || (Christmas.isDaughter(a) && Christmas.is(u));
      },
      holds: (s, a, u) => Christmas.family(a, u) || (Christmas.isDaughter(u) && Christmas.leaves(s, a)),
      // engine/kaipo.js `spared`: an ally's choice that would hit her is no choice, aimed at her or only catching her.
      harms(s, act) {
        const a = s.actors[act?.actor], t = act?.target;
        if (!["ability", "strike", "grapple", "playCard", "useItem"].includes(act?.type) || !t || !Christmas.leaves(s, a)) return false;
        const d = Christmas.daughter(s), on = Array.isArray(t) ? t : null, m = act.type === "ability" && H.ab(act.ability);
        if (t === d.id || (on && on[0] === d.x && on[1] === d.y)) return !m || m.effect !== "parley";
        return !!on && !!m?.area && m.area.shape !== "single" && H.areaTiles(s, a, m, on[0], on[1]).some(([x, y]) => x === d.x && y === d.y);
      },
      truces(s) {
        const d = Christmas.daughter(s);
        for (const u of Object.values(s.actors)) {
          if (Christmas.leaves(s, u)) { if (!(u.truceWith && u.truceWith !== d.id && u.truceUntil >= s.round)) { u.truceWith = d.id; u.truceUntil = s.round + 1; } }
          else if (d && u.side === "player" && u.truceWith === d.id) { u.truceWith = null; u.truceUntil = 0; }
        }
      },
      roundStart(s) {
        const v = Christmas.villain(s), d = Christmas.daughter(s);
        if (s.round === 1) H.ChristmasToys?.open(s);
        if (d) Christmas.truces(s);
        if (!v || !d || !Christmas.guards(s, d, v)) return;
        const cur = v.status.intercept;
        if (cur && cur.uses > 0 && cur.until >= v.ownerTurns && cur.by !== d.id) return;   // never over another's cover
        v.status.intercept = { by: d.id, uses: 1, mul: 1, range: row().guard.range, body: true, until: v.ownerTurns + 1, skipBlast: true, standing: true, letsBy: "truce" };
        if (s.round === 1) log(s, { kind: "effect", actor: d.id, target: v.id, text: `${d.name} stays close to her father: while she is within ${row().guard.range}, the first attack you aim at him each round lands on her.`, why: ["Area attacks reach him all the same.", "Your allies leave her alone while he stands, and she lets their attacks pass."] });
        if (s.round === 1 && s.christmas) log(s, { kind: "effect", actor: d.id, text: "Beat him while she is still standing, and she may listen to you. If she falls first, that chance is gone." });   // R-20261219-72 asks that the talk can be reached; Fairway AP: say so before the first blow
        if (s.round === 1) Christmas.tells(s, d, "begins");
      },

      // ── the order they fall in. Read between blows (the end of an action, the start of a turn), so one blow that fells both counts as both at once ──
      settle(s) {
        const v = Christmas.villain(s), d = Christmas.daughter(s);
        if (!v || !d || v.notArrived || d.notArrived) return;
        // The truce reads the order immediately, including the case where one blow felled both.
        if (s.christmas && s.christmas.villainFellFirst == null && (!up(v) || !up(d))) s.christmas.villainFellFirst = !up(v) && up(d);
        if (!up(v) && !s.christmasVillainDown) {
          s.christmasVillainDown = true;
          if (v.status) v.status.intercept = null;
          for (const u of Object.values(s.actors)) if (u.status?.christmasDebt) u.status.christmasDebt = null;
          Christmas.truces(s);
          log(s, { kind: "effect", actor: v.id, christmas: up(d) ? "villainFell" : "bothFell", text: up(d) ? `${v.name} is down, and every debt he wrote is void. ${d.name} has nobody left to guard.` : `${v.name} is down, and every debt he wrote is void.` });
          if (up(d)) Christmas.tells(s, d, "heFell");
        }
        if (!up(d) && !s.christmasDaughterDown) {
          s.christmasDaughterDown = true;
          if (v.status?.intercept?.by === d.id) v.status.intercept = null;
          s.terrainEffects = (s.terrainEffects || []).filter((e) => !(e.kind === "thorn" && e.owner === d.id));   // her turns have stopped, so nothing else would ever put the paper out
          if (up(v) && d.defeated && !d.escaped) Christmas.tells(s, d, "sheFell", true);
        }
        if (s.christmas?.villainFellFirst && !up(s.actors.player)) Christmas.truces(s);
      },

      // ── Talk Her Down (CVD2): once he has fallen first and she still stands, the player, if still standing, may speak to her on their own turn, one line at a time. The numbers are C.rules.christmas.talk ──
      // s.christmas.talk = { trust, sd, negatives, said: [ids], beats, last, closed, recruited }, opened by the first line. last: what her answer is to, read by christmas/encounter.js reply(). Only a real encounter has s.christmas.
      talkRules: () => C.rules.christmas.talk,
      talkOpen(s) {
        const d = Christmas.daughter(s);
        return !!s.christmas && s.christmas.villainFellFirst === true && up(s.actors.player) && up(d) && !d.persuaded && !d.husk && !d.status?.sealedBeast && !s.christmas.talk?.closed && !s.outcome;
      },
      // What may be said now: anything, as often as the player likes. A kind thing said again moves her only by `again`, so the talk can always still be won.
      talkOptions(s, id) {
        const a = s.actors[id], T = Christmas.talkRules();
        if (id !== "player" || s.phase !== "action" || s.order[s.turnIndex] !== id || !Christmas.talkOpen(s)) return null;
        const said = new Set(s.christmas.talk?.said || []);
        return { target: Christmas.daughter(s).id, name: Christmas.daughter(s).name, cost: T.cost, off: a.tempo < T.cost,
          lines: T.lines.map((l) => ({ id: l.id, label: l.label, off: a.tempo < T.cost, said: said.has(l.id) })) };
      },
      talk(s, a, lineId) {
        const T = Christmas.talkRules(), d = Christmas.daughter(s), line = T.lines.find((l) => l.id === lineId);
        if (a.id !== "player") return "Only you can talk her down.";
        if (!Christmas.talkOpen(s)) return s.christmas?.talk?.closed ? "She has stopped listening for this battle." : "There is nobody here to talk down.";
        if (!line) return "That is not something to say to her.";
        const t = s.christmas.talk || { ...T.opens, negatives: 0, said: [], beats: 0, last: null, closed: false, recruited: false };
        const spend = H.spendTempo(s, a, T.cost, "Talk Her Down"); if (spend) return spend;
        s.christmas.talk = t;
        const early = !!line.needsSd && t.sd < line.needsSd, again = !line.negative && t.said.includes(line.id), moves = !early && !again, add = moves ? line : again ? T.again : {}, cap = (n) => Math.max(0, Math.min(T.most, n));
        t.trust = cap(t.trust + (add.trust || 0)); t.sd = cap(t.sd + (add.sd || 0));
        t.negatives = line.negative ? t.negatives + 1 : early ? t.negatives : 0; if (!early && !t.said.includes(line.id)) t.said.push(line.id);   // an offer made too soon moves nothing, is neither kind nor cruel, and may be made again
        const beat = !early && !line.negative && t.beats < T.beats ? (t.beats += 1) : 0;   // her story, one part after each of the first kind things said, a repeat included, so nobody wins her without hearing it all
        t.last = { line: line.id, as: again ? "again" : early ? "early" : "said", beat, warn: !!line.negative && t.negatives === T.closesAfter - 1 };
        log(s, { kind: "parley", actor: a.id, target: d.id, christmasTalk: line.id, text: `${a.name} talks to ${d.name} and ${line.did}.` });
        if (t.trust >= T.joins.trust && t.sd >= T.joins.sd) {
          t.recruited = true; t.closed = true;
          log(s, { kind: "parley", actor: d.id, target: a.id, christmas: "talkedDown", text: `${d.name} is talked down. She fights you no longer.` });
          Parley.persuade(s, d, a);
        } else if (t.negatives >= T.closesAfter) {
          t.closed = true; Christmas.truces(s);
          log(s, { kind: "parley", actor: d.id, target: a.id, christmas: "talkClosed", text: `${d.name} stops listening. The talk is closed for this battle.`, why: [`${T.closesAfter} unkind lines with no kind one between them.`] });
        }
      },
      // damage.js: even after the player's blow, keep allies from picking her as long as the player can still talk.
      struck(s, a, u, dmg) {
        if (dmg > 0 && s.christmasVillainDown && s.christmas && a && (a.id === "player" || a.soulOf === "player") && Christmas.isDaughter(u) && Christmas.talkOpen(s)) Christmas.truces(s);
      },

      // ── ai.js ──
      wealth: (u) => (u.tempo || 0) + (u.bankedTempo || 0) + (u.pf || 0),
      richest(s, a, foes) {
        return foes.slice().sort((p, q) => Christmas.wealth(q) - Christmas.wealth(p) || dist(s, a.x, a.y, p.x, p.y) - dist(s, a.x, a.y, q.x, q.y) || (p.id < q.id ? -1 : 1))[0] || null;
      },
      // Whom he goes for: the richest within reach of a bill, or the richest of all when nobody is.
      prey(s, a, foes) {
        if (!Christmas.is(a) || !foes.length) return null;
        const near = foes.filter((u) => dist(s, a.x, a.y, u.x, u.y) <= row().reach);
        return Christmas.richest(s, a, near.length ? near : foes);
      },
      foes: (s, a) => Object.values(s.actors).filter((u) => up(u) && u.side !== a.side && u.side !== "bystander" && H.Civilian.atWar(s, a, u) && H.Factions.atWar(s, a, u) && !(a.truceWith === u.id && a.truceUntil >= s.round)),
      aiAction(s, a) {
        const cast = (key, u) => {
          const id = ID(key), x = H.availableAbilities(s, a.id).find((y) => y.id === id && y.affordable);
          const act = x && { type: "ability", actor: a.id, ability: id, target: [u.x, u.y] };
          return act && H.apply(s, act, { preview: true }).ok ? act : null;
        };
        if (!Christmas.is(a) || (a.forceTarget && a.forceTargetUntil >= s.round)) return null;
        const u = Christmas.prey(s, a, Christmas.foes(s, a));
        if (!u || dist(s, a.x, a.y, u.x, u.y) > row().reach + 1) return null;
        // With no toy standing and not enough left to bill and wind one up, the toy comes first: billing first left him short of one every turn after the second (CVD1t).
        const T = H.ChristmasToys, short = a.tempo < (T?.rules(s)?.ap || 0) + (C.abilities[ID("invoice")].tempoCost || 0), toy = T && short && !T.standing(s, a.side).length ? T.candidate(s, a) : null;
        if (toy && H.apply(s, toy, { preview: true }).ok) return toy;
        if (!Christmas.owes(u) && a.actionsThisTurn === 0) { const bill = cast("invoice", u); if (bill) return bill; }
        return cast("collections", u);   // his only once he is enraged
      },
      // While he stands she does not walk out of reach of him.
      strays(s, a, to) {
        if (!Christmas.isDaughter(a)) return false;
        const v = Christmas.villain(s), R = row()?.guard.range;
        return !!v && Christmas.guards(s, a, v) && fromBody(s, to[0], to[1], v) > R && fromBody(s, to[0], to[1], v) >= fromBody(s, a.x, a.y, v);
      },
    };
    return { Christmas: Object.assign(Christmas, { SAYS }) };
  })();
});
