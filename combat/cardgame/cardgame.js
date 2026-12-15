"use strict";
// Card Game room, slice CG1 (specs/CARD_GAME.md; R-20261203-13, R-20261203-14, R-20261204-50).
// Freezes the outside battle via Pocket stash/restore (`s.film = { kind: "cardDuel", ... }`) while two
// deck-holding fighters stand apart on a 5x5 ground and fire one card a turn until both run out or one falls.
// Challenge UI/AP cost, Fame rows, crew standing, AI challenge/accept and dialogue land in CG2/CG2b.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatCardGame = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const G = () => (typeof self !== "undefined" ? self : globalThis);
  const Pocket = () => (typeof module === "object" && module.exports ? require("../director/pocket.js") : G().ConceptCombatPocket);
  const CardsLib = () => (typeof module === "object" && module.exports ? require("../cards/cards.js") : G().ConceptCombatCards);

  const RULES = {
    size: 5,
    challengerSeat: [1, 2],
    challengedSeat: [4, 2],
    range: 5,
    apCost: 20,
    fameWin: 2,
    fameDecline: -2,
    repDecline: -5,
  };
  const CHOICES = ["accept", "decline"];
  const ALLOWED_DUEL_ACTIONS = new Set(["playCard", "burnCard"]);
  // Outside tile-keyed lists stashed cleanly alongside Pocket.LISTS (mirroring banquet.js).
  const STASHED = { mise: null, trueFormFields: [], traps: [], fish: [], treeBraces: [] };

  const sealed = (s) => s?.film?.kind === "cardDuel";
  const isDuelist = (s, id) => !!(sealed(s) && id && (id === s.film.challengerId || id === s.film.challengedId));
  const live = (u) => !!u && !u.defeated && !u.escaped && !u.notArrived;
  const pairKey = (a, b) => [a, b].sort().join("|");
  const pairMet = (s, a, b) => !!s?.cardGamePairs?.[pairKey(a, b)];
  const unusedIndices = (s, id) => (s?.cardplay?.by?.[id]?.deck || []).reduce((acc, e, i) => (e && !e.used ? (acc.push(i), acc) : acc), []);
  const hasUnusedCard = (s, id) => unusedIndices(s, id).length > 0;
  const hasReadyCard = (s, id, H) => (H?.Cards?.options?.(s, id) || []).some((r) => r.state === "ready");

  function roomArena() {
    const n = RULES.size;
    const arena = {
      name: "Card Game",
      w: n,
      h: n,
      map: Array(n).fill(".".repeat(n)),
      height: Array.from({ length: n }, () => Array(n).fill(0)),
      objects: [],
      structures: [],
      cardDuel: true,
    };
    return arena;
  }

  function canOpen(s, challenger, challenged) {
    if (s?.film) return "A room or a film is already open.";
    if (s?.trial) return "A courtroom trial is already open.";
    if (!live(challenger) || !live(challenged)) return "Both duelists must be standing.";
    if (challenger.id === challenged.id || challenger.side === challenged.side) return "Challenge a foe, not your own side.";
    if (challenger.dive || challenged.dive) return "Cannot challenge to a Card Game while below the surface.";
    if (challenger.projected || challenged.projected || challenger.soulOf || challenged.soulOf) return "Cannot challenge to a Card Game while projected.";
    if ([challenger, challenged].some((u) => u.husk || u.soulless || u.soulId)) return "Cannot challenge to a Card Game while a body has no soul in it.";
    if (!hasUnusedCard(s, challenger.id)) return "You need an unused card in your deck to challenge.";
    if (!hasUnusedCard(s, challenged.id)) return `${challenged.name} has no unused cards to duel with.`;
    if (pairMet(s, challenger.id, challenged.id)) return `You have already met ${challenged.name} in a Card Game this battle.`;
    return null;
  }

  function stripRoomZones(s, H) {
    for (const z of s.cardplay?.zones || []) {
      const stateKey = `zone:${z.cardId}`;
      for (const u of Object.values(s.actors || {})) {
        if (u.states?.[stateKey]) {
          if (H?.States?.remove) H.States.remove(s, u, stateKey, "the zone is gone");
          else delete u.states[stateKey];
        }
      }
    }
    if (s.cardplay) s.cardplay.zones = [];
  }

  // Cleanup for any actor spawned inside the sealed room (e.g. a card familiar), mirroring director.js:forgetActor.
  function forgetRoomActor(s, id, H) {
    const owns = (p) => p && (p.attacker === id || p.inst?.owner === id || p.owner === id);
    if (s.scheduled) s.scheduled = s.scheduled.filter((e) => !owns(e));
    if (s.pendingStack) s.pendingStack = s.pendingStack.filter((p) => !owns(p));
    if (owns(s.pending)) {
      s.pending = (s.pendingStack || []).pop() || null;
      s.phase = s.pending ? "response" : "action";
    }
    H?.Rites?.retainCaptureHistory?.(s, s.actors[id]);
    delete s.actors[id];
    if (s.knowledge) {
      delete s.knowledge[id];
      for (const map of Object.values(s.knowledge)) if (map && typeof map === "object") delete map[id];
    }
    if (s.disclosures) delete s.disclosures[id];
    if (s.observedAbilities) delete s.observedAbilities[id];
    if (s.insight?.decks) delete s.insight.decks[id];
    if (s.insight?.knowledge) delete s.insight.knowledge[id];
  }

  function open(s, challenger, challenged, H) {
    const why = canOpen(s, challenger, challenged);
    if (why) return { ok: false, reason: why };
    (s.cardGamePairs ||= {})[pairKey(challenger.id, challenged.id)] = true;
    const no = (s.cardDuelSeq = (s.cardDuelSeq || 0) + 1);
    const pos = { [challenger.id]: [challenger.x, challenger.y], [challenged.id]: [challenged.x, challenged.y] };
    const startLf = { [challenger.id]: challenger.lf, [challenged.id]: challenged.lf };
    const savedZones = (s.cardplay?.zones || []).map((z) => ({ ...z }));
    stripRoomZones(s, H);
    const saved = Pocket().stash(s, [challenger.id, challenged.id], roomArena(), STASHED);
    challenger.x = RULES.challengerSeat[0];
    challenger.y = RULES.challengerSeat[1];
    challenged.x = RULES.challengedSeat[0];
    challenged.y = RULES.challengedSeat[1];
    s.order = [challenged.id, challenger.id];   // the challenged fires first (CARD_GAME.md section 2)
    s.turnIndex = 0;
    s.film = {
      kind: "cardDuel",
      no,
      owner: challenger.id,
      challengerId: challenger.id,
      challengedId: challenged.id,
      phase: "choice",
      turn: 0,
      pos,
      startLf,
      savedZones,
      saved,
    };
    H?.log?.(s, {
      kind: "cardDuel",
      actor: challenger.id,
      target: challenged.id,
      text: `${challenger.name} challenges ${challenged.name} to a Card Game. The battle holds its breath.`,
    });
    return { ok: true };
  }

  const chooser = (s) => (sealed(s) && s.film.phase === "choice" && live(s.actors?.[s.film.challengedId]) ? s.film.challengedId : null);

  function choose(s, a, action, H) {
    const f = s.film;
    if (!sealed(s) || f.phase !== "choice") return "There is no Card Game challenge to answer.";
    if (!a || a.id !== f.challengedId) return "Only the challenged fighter answers.";
    if (!CHOICES.includes(action.choice)) return "Choose: accept or decline.";
    if (action.choice === "decline") {
      H?.log?.(s, { kind: "cardDuel", actor: a.id, target: f.challengerId, choice: "decline", text: `${a.name} backs down.` });
      collapse(s, H, "decline");
      return null;
    }
    f.phase = "duel";
    const ch = s.actors[f.challengerId], cd = s.actors[f.challengedId];
    f.startLf = { [f.challengerId]: ch ? ch.lf : 0, [f.challengedId]: cd ? cd.lf : 0 };
    s.turnIndex = 0;
    H?.log?.(s, { kind: "cardDuel", actor: a.id, target: f.challengerId, choice: "accept", text: `${a.name} accepts the Card Game.` });
    return null;
  }

  function refuses(s, a, action) {
    if (!sealed(s)) return null;
    if (s.film.phase === "choice") return "Choose: accept or decline the Card Game.";
    if (isDuelist(s, a?.id) && !ALLOWED_DUEL_ACTIONS.has(action.type)) return "In a Card Game you may only fire a card or Burn a card.";
    return null;
  }

  function misfire(s, a, cardIndex, H) {
    const by = s.cardplay?.by?.[a?.id];
    const idx = cardIndex != null ? cardIndex : (by?.deck || []).findIndex((e) => e && !e.used);
    const entry = idx >= 0 ? by?.deck?.[idx] : null;
    if (!entry || entry.used) return "No unused card left to misfire.";
    const card = CardsLib()?.byId?.(entry.id);
    const cardName = card?.name || entry.id;
    entry.used = true;
    entry.usedRound = s.round;
    by.turnStamp = a.ownerTurns;
    by.played = (by.played || 0) + 1;
    H?.log?.(s, { kind: "cardMisfire", actor: a.id, card: entry.id, text: `${a.name}'s ${cardName} misfires.` });
    return null;
  }

  function burn(s, a, action, H) {
    if (!sealed(s) || s.film.phase !== "duel") return "Burn a card is only used inside a Card Game.";
    if (!isDuelist(s, a?.id)) return "Only a duelist may Burn a card.";
    const pick = action.card != null ? action.card : null;
    const err = misfire(s, a, pick, H);
    return err;
  }

  function onDuelTurnStart(s, a, ctx, H) {
    if (!sealed(s) || s.film.phase !== "duel" || !isDuelist(s, a?.id)) return false;
    if (a.defeated) {
      H.endTurn(s);
      return true;
    }
    if (!hasUnusedCard(s, a.id)) {
      H.log(s, { kind: "cardDuel", actor: a.id, text: `${a.name} is out of cards and stands their ground.` });
      s.film.turn += 1;
      H.endTurn(s);
      return true;
    }
    const blocked = !!(
      ctx?.wasStunned ||
      H.Instinct?.lying?.(a) ||
      H.States?.blocksAll?.(s, a) ||
      a.status?.detained ||
      a.status?.foldedAway ||
      a.status?.buried ||
      a.status?.verse?.freeAp ||
      a.husk || a.soulless || a.flattened ||
      !hasReadyCard(s, a.id, H)
    );
    if (blocked) {
      if (a.flattened) { a.flattened = false; a.popped = true; }   // a flattened duelist misfires instead of sitting out, and is whole again after
      misfire(s, a, null, H);
      s.film.turn += 1;
      H.endTurn(s);
      return true;
    }
    return false;
  }

  function afterTurn(s) {
    if (sealed(s)) s.film.turn += 1;
  }

  function wrap() {
    // Card Game has no take cap and never advances the outside round while duelists still hold cards.
  }

  function resolveCheck(s) {
    if (!sealed(s) || s.film.phase !== "duel") return null;
    const f = s.film, ch = s.actors[f.challengerId], cd = s.actors[f.challengedId];
    if (!ch || ch.defeated || !cd || cd.defeated) return "defeat";
    if (!hasUnusedCard(s, f.challengerId) && !hasUnusedCard(s, f.challengedId)) return "bothOut";
    return null;
  }

  function computeWinner(s, f, reason, H) {
    const ch = s.actors[f.challengerId], cd = s.actors[f.challengedId];
    if (reason === "defeat") {
      if (ch && !ch.defeated && (!cd || cd.defeated)) {
        H?.log?.(s, { kind: "cardDuel", actor: f.challengerId, target: f.challengedId, text: `${cd?.name || "The foe"} succumbs to their wounds.` });
        return f.challengerId;
      }
      if (cd && !cd.defeated && (!ch || ch.defeated)) {
        H?.log?.(s, { kind: "cardDuel", actor: f.challengedId, target: f.challengerId, text: `${ch?.name || "The challenger"} succumbs to their wounds.` });
        return f.challengedId;
      }
      H?.log?.(s, { kind: "cardDuel", actor: f.challengerId, text: "The duel is a draw." });
      return null;
    }
    H?.log?.(s, { kind: "cardDuel", actor: f.challengerId, text: "Both are out of cards." });
    const lossCh = ((f.startLf?.[f.challengerId] ?? ch?.lf ?? 0) - (ch?.lf ?? 0)) / Math.max(1, ch?.maxLF || 1);
    const lossCd = ((f.startLf?.[f.challengedId] ?? cd?.lf ?? 0) - (cd?.lf ?? 0)) / Math.max(1, cd?.maxLF || 1);
    if (Math.abs(lossCh - lossCd) < 1e-9) {
      H?.log?.(s, { kind: "cardDuel", actor: f.challengerId, text: "The duel is a draw." });
      return null;
    }
    return lossCh < lossCd ? f.challengerId : f.challengedId;
  }

  function collapse(s, H, reason) {
    if (!sealed(s)) return;
    const f = s.film;
    stripRoomZones(s, H);
    const keepIds = new Set([f.challengerId, f.challengedId]);
    for (const id of Object.keys(s.actors || {})) {
      if (!keepIds.has(id)) forgetRoomActor(s, id, H);
    }
    if (reason !== "decline") {
      const winner = computeWinner(s, f, reason, H);
      (s.cardGameResults ||= []).push({
        no: f.no,
        challengerId: f.challengerId,
        challengedId: f.challengedId,
        reason,
        winner,
        draw: winner === null,
      });
    }
    for (const id of [f.challengerId, f.challengedId]) {
      const u = s.actors[id], at = f.pos?.[id];
      if (u && at) {
        u.x = at[0];
        u.y = at[1];
      }
    }
    Pocket().restore(s, f.saved);
    if (s.cardplay) {
      s.cardplay.zones = (f.savedZones || []).map((z) => ({ ...z }));
      H?.Cards?.sweep?.(s);
    }
    const ch = s.actors[f.challengerId];
    if (reason !== "decline" && ch) ch.tempo = 0;   // challenger's outside turn ended when Accept opened the room
    s.film = null;
    if (reason !== "decline") {
      H?.log?.(s, { kind: "cardDuel", actor: f.challengerId, text: "The Card Game ends. The battle resumes." });
    }
  }

  return { RULES, sealed, canOpen, open, chooser, choose, refuses, burn, onDuelTurnStart, afterTurn, wrap, resolveCheck, collapse };
});
