"use strict";
// Rival Aims (spec specs/RIVAL-AIMS.md, slice RA1): visible clocks carrying consequences that race the player's objective.
// Last Verdict and Heart Court keep their own endings and refuse rival aims.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatRivalAims = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const MAX_AIMS = 3;
  const MAX_REINFORCE_WAVE = 3;
  const KINDS = ["hold", "channel", "deliver", "count", "untouched"];
  const CONSEQUENCES = ["defeat", "reinforce", "forbid", "mercy", "peace", "withdraw", "empower"];
  const FORBIDS = ["rites", "summons", "ultimates"];   // RA2: the capabilities a forbid can take from the opposing side
  // RA2 (spec section "Consequences"): the action types each forbid refuses. Rites: beginning, stepping and sealing, and Love's
  // For You, which opens a steady rite (riteAbandon stays open, so a unit mid-rite can always let it go). Summons: the call
  // actions the Chef's table also refuses (banquet/banquet.js CALLS), any technique whose effect is a summon or a dream space,
  // and a summon card (engine/cards.js asks with the card's kind). Ultimates: any act naming an ultimate, and a summon's ultimate.
  const RITE_ACTS = new Set(["ritual", "riteStep", "riteComplete", "forYou"]);
  const CALL_ACTS = new Set(["summon", "callPact", "callPack", "callBeast", "callDream", "monsterSummon", "attend", "treeant", "bead", "wakeDream", "focusDream", "lucidDream", "lucidShape", "dreamSpace", "nameDream", "tameBeast"]);
  const FORBID_TEXT = { rites: (label) => `Rites are closed to you: ${label}.`, summons: (label) => `No summons answer: ${label}.`, ultimates: (label) => `Ultimates are sealed: ${label}.` };
  const DREAM_ACTS = new Set(["wakeDream", "focusDream", "lucidDream", "lucidShape", "dreamSpace", "nameDream"]);   // refused with the calls, but they call nothing: the refusal says so
  const callText = (t, def, label) => (t === "tameBeast" ? `No beast will be tamed: ${label}.` : DREAM_ACTS.has(t) || def?.effect === "dreamSpace" ? `The dream is closed to you: ${label}.` : FORBID_TEXT.summons(label));
  // What the bound side is told it lost, true in every case: Death's Door (the player's hero only) and an ultimate already ordered are not asked by refuses.
  const FORBID_LOST = {
    rites: () => "no rites",
    summons: (bound) => `no new summons, no taming and no dream acts (summons on the field stay${bound === "player" ? ", and Death's Door can still answer" : ""})`,
    ultimates: () => "no new ultimates (one already ordered still fires)",
  };
  // How the bound side can still win when its hits leave the others at 1 LF: what modes.js outcome and objectives.js really end on. A foe who
  // comes to terms leaves the field (R-20261122-79), so talk ends every mode but Survive, which runs out its rounds.
  const MERCY_WAYS = {
    classic: "win by talk or subdue",
    sumo: "win by talk, subdue or ring-out",
    escape: "win by the exit, by talk or subdue",
    survive: "win by lasting the rounds; a subdued foe does not end it",
    assassinate: "win by talk with the mark, or the mark must fall; subduing them does not win it",
  };
  function mercyWays(s) {
    if (s.mode !== "scenario") return MERCY_WAYS[s.mode || "classic"] || "win by talk or subdue";
    const o = s.rules?.scenario?.objective || {};
    if (o.kind === "bounty") return "win by talk, or take the mark alive";
    return `win by ${o.kind === "survive" && !o.clear ? "" : "talk or by "}the objective; a subdued foe still counts as standing`;
  }
  const opposing = (side) => (side === "player" ? "enemy" : side === "enemy" ? "player" : null);

  const clone = (v) => (v == null ? v : JSON.parse(JSON.stringify(v)));
  const dist = (ax, ay, bx, by) => Math.abs(ax - bx) + Math.abs(ay - by);
  const inHeartCourt = (s) => !!(s && s.heartCourt);
  const isStunned = (a) => !!(a && ((a.status?.stun?.points || 0) > 0 || a.states?.incapacitated));

  function underTruce(s, holder) {
    if (!s || !holder) return false;
    if (holder.truce && holder.truce.until >= s.round && holder.truce.side === "player") return true;
    for (const u of Object.values(s.actors || {})) {
      if (u.side !== "player" || u.defeated || u.escaped || u.notArrived) continue;
      if ((holder.truceWith === u.id && holder.truceUntil >= s.round) || (u.truceWith === holder.id && u.truceUntil >= s.round)) return true;
    }
    return false;
  }

  function validateRow(row) {
    if (!row || typeof row !== "object") return { ok: false, error: "Invalid rival aim row." };
    if (typeof row.id !== "string" || !row.id.trim()) return { ok: false, error: "Rival aim requires an id." };
    if (typeof row.label !== "string" || !row.label.trim()) return { ok: false, error: "Rival aim requires a label." };
    if (!KINDS.includes(row.kind)) return { ok: false, error: `Unknown rival aim kind: ${row.kind}.` };
    if (!Number.isInteger(row.need) || row.need < 1) return { ok: false, error: "Rival aim requires positive integer need." };
    if (typeof row.counter !== "string" || !row.counter.trim()) return { ok: false, error: "Rival aim requires a counter." };
    if (!row.consequence || !CONSEQUENCES.includes(row.consequence.kind)) {
      return { ok: false, error: `Unknown rival aim consequence: ${row.consequence?.kind}.` };
    }
    if (row.consequence.kind === "defeat" && row.need < 3) {
      return { ok: false, error: "Defeat rival aim requires need >= 3." };
    }
    if (row.consequence.kind === "empower" && (typeof row.consequence.state !== "string" || !row.consequence.state.trim())) {
      return { ok: false, error: "Empower rival aim requires a state id." };
    }
    if (row.consequence.kind === "forbid" && !FORBIDS.includes(row.consequence.what)) {   // RA2: the row names what is lost, { kind: "forbid", what: "rites" | "summons" | "ultimates" }
      return { ok: false, error: `Forbid rival aim requires what: ${FORBIDS.join(", ")}.` };
    }
    return { ok: true };
  }

  function bfsCanReach(s, sx, sy, tx, ty, budget) {
    if (sx === tx && sy === ty) return budget >= 0;
    const map = s.arena?.map;
    if (!Array.isArray(map) || !map.length) return dist(sx, sy, tx, ty) <= budget;
    const h = map.length, w = map[0].length;
    const blocked = (x, y) => x < 0 || y < 0 || x >= w || y >= h || map[y][x] === "#" ||
      (s.barriers || []).some((b) => !b.passable && b.x === x && b.y === y);
    const seen = new Set([`${sx},${sy}`]);
    const q = [[sx, sy, 0]];
    for (let i = 0; i < q.length; i++) {
      const [x, y, d] = q[i];
      if (d >= budget) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy, k = `${nx},${ny}`;
        if (nx === tx && ny === ty) return true;
        if (seen.has(k) || blocked(nx, ny)) continue;
        seen.add(k); q.push([nx, ny, d + 1]);
      }
    }
    return false;
  }

  function canPlayerReach(s, targetTile, maxRounds, H) {
    if (!s || !Array.isArray(targetTile) || targetTile.length < 2) return false;
    const [tx, ty] = targetTile;
    const rounds = Math.max(0, maxRounds);
    const players = Object.values(s.actors || {}).filter((u) => u && u.side === "player" && !u.defeated && !u.notArrived && !u.escaped);
    if (!players.length) return false;
    for (const p of players) {
      if (p.x === tx && p.y === ty) return true;
      const rawBudget = H?.moveBudgetFor ? H.moveBudgetFor(s, p) : (s.rules?.moveBudget ?? 4);
      const perRound = Math.max(1, H?.Injury?.moveBudget ? H.Injury.moveBudget(s, p, rawBudget) : rawBudget);
      const totalBudget = rounds * perRound;
      if (H?.paths) {
        if (H.paths(s, p.x, p.y, totalBudget, "route", [tx, ty])?.pathTo(tx, ty)) return true;
      } else if (bfsCanReach(s, p.x, p.y, tx, ty, totalBudget)) {
        return true;
      }
    }
    return false;
  }

  function logLine(s, H, entry) {
    if (H?.log) H.log(s, entry);
    else (s.log ||= []).push({ round: s.round || 0, ...entry });
  }

  function register(s, actor, row, H) {
    if (!s || !actor || !row) return { ok: false, error: "Rival aim registration requires state, actor and row." };
    if (s.vignette || inHeartCourt(s)) {
      const msg = "Rival aims are inactive in Last Verdict and Heart Court.";
      logLine(s, H, { kind: "rivalAim", actor: actor.id, text: msg });
      return { ok: false, error: msg };
    }
    s.rivalAims ||= [];
    if (s.rivalAims.length >= MAX_AIMS) return { ok: false, error: "Battle holds at most 3 rival aims." };
    if (s.rivalAims.some((a) => a.holder === actor.id && a.id === row.id)) {
      return { ok: false, error: `Rival aim ${row.id} is already registered for ${actor.id}.` };
    }
    const v = validateRow(row);
    if (!v.ok) return v;
    if (row.consequence.kind === "defeat") {
      const holderReachable = canPlayerReach(s, [actor.x, actor.y], row.need - 1, H);
      const tileReachable = Array.isArray(row.tile) && canPlayerReach(s, row.tile, row.need - 1, H);
      if (!holderReachable && !tileReachable) {
        return { ok: false, error: `Unreachable defeat aim ${row.id}: no player unit can reach within ${row.need - 1} rounds.` };
      }
    }
    let lastDist = null;
    if (row.kind === "deliver" && row.token && Array.isArray(row.tile)) {
      const tok = s.actors?.[row.token];
      if (tok) lastDist = dist(tok.x, tok.y, row.tile[0], row.tile[1]);
    }
    const entry = {
      id: row.id,
      holder: actor.id,
      side: actor.side,
      label: row.label,
      kind: row.kind,
      need: row.need,
      progress: 0,
      fired: false,
      closed: false,
      tile: Array.isArray(row.tile) ? row.tile.slice(0, 2) : null,
      token: row.token ?? null,
      consequence: clone(row.consequence),
      counter: row.counter,
      reveal: row.reveal || row.counter,
      lastDist,
      missingLogged: false,
    };
    s.rivalAims.push(entry);
    injectObserve(s, entry);   // RA4: Observe on the holder can reveal the counter
    return { ok: true, aim: entry };
  }

  // RA4: open aims the HUD and preview read; Observe injects a tell card naming the counter.
  function openAims(s) {
    return (s?.rivalAims || []).filter((a) => a && !a.fired && !a.closed);
  }
  function observeCard(aim) {
    if (!aim) return null;
    const reveal = (typeof aim.reveal === "string" && aim.reveal.trim()) ? aim.reveal.trim() : "";
    const counter = (typeof aim.counter === "string" && aim.counter.trim()) ? aim.counter.trim() : "";
    const cons = aim.consequence?.kind ? String(aim.consequence.kind) : "";
    let text = reveal || (counter ? `Counter: ${counter}.` : "An opposing aim ticks here.");
    if (counter && !text.toLowerCase().includes(counter.toLowerCase())) text = `${counter}. ${text}`;
    if (cons && !text.toLowerCase().includes(cons.toLowerCase())) text = `${text} If it fills: ${cons}.`;
    return {
      id: `rivalAim:${aim.holder}:${aim.id}`,
      kind: "tell",
      text,
      difficulty: 1,
      open: false,
      unlocks: [],
      key: "tell",
      tie: 0,
      rivalAim: aim.id,
    };
  }
  function injectObserve(s, aim) {
    if (!s?.insight?.decks || !aim) return;
    const deck = s.insight.decks[aim.holder];
    if (!deck || !Array.isArray(deck.cards)) return;
    const card = observeCard(aim);
    if (!card || deck.cards.some((c) => c.id === card.id)) return;
    deck.cards.push(card);
  }
  function hudLines(s) {
    return openAims(s).map((a) => {
      const holder = s.actors?.[a.holder];
      return {
        holder: a.holder,
        name: holder?.name || a.holder,
        label: a.label,
        progress: a.progress,
        need: a.need,
        counter: a.counter,
        text: `${holder?.name || a.holder} · ${a.label} · ${a.progress}/${a.need}`,
      };
    });
  }

  function battleStart(s, H) {
    if (!s) return;
    s.rivalAims ||= [];
    s.rivalAimRound = { hit: {}, channeled: {} };
    for (const a of Object.values(s.actors || {})) {
      if (!a || a.defeated || a.notArrived || !a.rivalAim) continue;
      const r = register(s, a, a.rivalAim, H);
      if (!r.ok && !(s.vignette || inHeartCourt(s))) {
        logLine(s, H, { kind: "rivalAim", actor: a.id, error: r.error, text: `${a.name}'s aim refused: ${r.error}` });
      }
    }
  }

  function onArrival(s, actor, H) {
    if (!s || !actor || actor.defeated || actor.notArrived || !actor.rivalAim) return null;
    const r = register(s, actor, actor.rivalAim, H);
    if (!r.ok && !(s.vignette || inHeartCourt(s))) {
      logLine(s, H, { kind: "rivalAim", actor: actor.id, error: r.error, text: `${actor.name}'s aim refused on arrival: ${r.error}` });
    }
    return r;
  }

  function noteChannel(s, actor, aimId) {
    if (!s || !actor || typeof aimId !== "string") return;
    s.rivalAimRound ||= { hit: {}, channeled: {} };
    (s.rivalAimRound.channeled ||= {})[`${actor.id}:${aimId}`] = s.round;
  }

  function noteHit(s, src, tgt) {
    if (!s || !tgt || (src && src.side === tgt.side)) return;
    s.rivalAimRound ||= { hit: {}, channeled: {} };
    (s.rivalAimRound.hit ||= {})[tgt.id] = s.round;
  }

  function addReinforceWave(s, aim, H) {
    const rawWave = Array.isArray(aim.consequence.wave) ? aim.consequence.wave : [];
    const slice = rawWave.slice(0, MAX_REINFORCE_WAVE);
    const baseMaxLF = s.rules?.maxLF || 100;
    const baseMaxPF = s.rules?.maxPF || 20;
    const added = [];
    for (let i = 0; i < slice.length; i++) {
      const w = slice[i] || {};
      const id = w.id && !s.actors[w.id] ? w.id : `aim-${aim.id}-wave-${++s.seq}`;
      const at = Array.isArray(w.at) ? w.at : [0, 0];
      const actor = {
        id,
        character: w.character || "student",
        name: w.name || `Reinforcement ${i + 1}`,
        side: w.side || aim.side,
        ai: w.ai || ((w.side || aim.side) === "player" ? "ally" : "aggressive"),
        traits: (w.traits || []).slice(),
        maxLF: w.maxLF || baseMaxLF,
        maxPF: w.maxPF || baseMaxPF,
        lf: w.lf ?? w.maxLF ?? baseMaxLF,
        pf: w.pf ?? w.maxPF ?? baseMaxPF,
        ultimateCharge: 0,
        x: at[0],
        y: at[1],
        level: w.level || 1,
        proficiency: w.proficiency || 1,
        abilities: (w.abilities || []).slice(),
        status: {},
        tempo: 0,
        tempoCapacity: 0,
        reaction: s.rules?.reactionsPerRound ?? 1,
        defeated: true,
        notArrived: true,
        arrivesRound: (s.round || 0) + 1,
        arrivesFor: w.arrivesFor || null,
        rivalAim: w.rivalAim ? clone(w.rivalAim) : null,
      };
      s.actors[id] = actor;
      if (!s.order.includes(id)) s.order.push(id);
      (s.disclosures ||= {})[id] = {};
      (s.observedAbilities ||= {})[id] = [];
      added.push(id);
    }
    return added;
  }

  function applyWithdraw(s, aim, holder) {
    const tokenKey = aim.token ?? aim.consequence.token ?? null;
    const withdrawn = (s.withdrawn ||= []);
    const tok = typeof tokenKey === "string" ? s.actors?.[tokenKey] : null;
    if (tok) {
      tok.escaped = true;
      tok.withdrawn = true;
      tok.leaveReason = aim.label;
      tok.tempo = 0;
      const idx = s.order.indexOf(tok.id);
      if (idx >= 0) { s.order.splice(idx, 1); if (idx <= s.turnIndex && s.turnIndex > 0) s.turnIndex--; }
      delete s.actors[tok.id];
      withdrawn.push({ aim: aim.id, holder: holder?.id || aim.holder, kind: "unit", token: tok.id, round: s.round, escaped: true, defeated: false });
    } else if (typeof tokenKey === "string" || typeof aim.consequence.item === "string") {
      const item = aim.consequence.item || tokenKey;
      for (const u of Object.values(s.actors || {})) {
        const idx = Array.isArray(u.inventory) ? u.inventory.indexOf(item) : -1;
        if (idx >= 0) { u.inventory.splice(idx, 1); break; }
      }
      withdrawn.push({ aim: aim.id, holder: holder?.id || aim.holder, kind: "item", item, round: s.round });
    }
    if (holder && s.actors?.[holder.id] && holder.id !== tokenKey) {
      holder.escaped = true;
      holder.withdrawn = true;
      holder.leaveReason = aim.label;
      holder.tempo = 0;
      const idx = s.order.indexOf(holder.id);
      if (idx >= 0) { s.order.splice(idx, 1); if (idx <= s.turnIndex && s.turnIndex > 0) s.turnIndex--; }
      delete s.actors[holder.id];
    }
  }

  function fireConsequence(s, aim, holder, H) {
    if (!s || !aim || aim.fired) return;
    aim.fired = true;
    const c = aim.consequence || {};
    const name = holder?.name || aim.holder;
    let detail = "";
    if (c.kind === "defeat") {
      if (!s.outcome) {
        s.outcome = { winner: aim.side, ...(aim.side === "player" ? { how: "aim" } : {}), round: s.round, reason: aim.label, text: `${name} achieves ${aim.label}: defeat.` };
        s.phase = "over";
      }
      detail = `victory for ${aim.side}; counter was ${aim.counter}`;
    } else if (c.kind === "peace") {
      if (!s.outcome) {
        s.outcome = { winner: "none", round: s.round, reason: aim.label, text: `${name} achieves ${aim.label}: peace.` };
        s.phase = "over";
      }
      detail = `truce concludes the battle; counter was ${aim.counter}`;
    } else if (c.kind === "reinforce") {
      const added = addReinforceWave(s, aim, H);
      detail = `${added.length} reinforcements arrive next round; fight through or stop ${aim.counter}`;
    } else if (c.kind === "empower") {
      if (c.state && holder && !holder.defeated) {
        H?.States?.grant?.(s, holder, c.state, { ...(c.opt || {}), source: holder.id });
      }
      detail = `${name} gains ${c.state || "power"}; wait out the state or bring them down`;
    } else if (c.kind === "withdraw") {
      applyWithdraw(s, aim, holder);
      detail = `the prize leaves the field (${aim.token ?? c.item ?? "token"}); fight on without it`;
    } else if (c.kind === "forbid" || c.kind === "mercy") {
      const bound = opposing(aim.side);
      if (bound) {
        const binds = ((s.rivalBinds ||= {})[bound] ||= {});
        const key = c.kind === "forbid" ? c.what : "mercy";
        if (!binds[key]) binds[key] = { aim: aim.id, holder: aim.holder, side: aim.side, label: aim.label };   // the first bind of a kind stands; a second aim of the same kind adds nothing
      }
      detail = !bound ? `nothing is lost, because ${name} stands with neither side`   // a third side opposes no one side, so nothing was bound above
        : c.kind === "forbid" ? `the ${bound} side has ${FORBID_LOST[c.what]?.(bound) || "lost a power"} for the rest of the battle; win without it`
        : `beaten, not broken: the ${bound} side's hits leave ${aim.side} units at 1 LF; ${mercyWays(s)}`;
    } else {
      detail = `${c.kind} registered; counter: ${aim.counter}`;
    }
    logLine(s, H, { kind: "rivalAim", actor: aim.holder, aimId: aim.id, consequence: c.kind, text: `${name} achieves ${aim.label}: ${detail}.` });
  }

  // RA2: what a side has lost. forbidden is pure, for the UI and the AI slices (RA3, RA4); refuses is asked by the engine's
  // one action gate (engine/states.js refuses, which apply, the AI's technique list and the move lists all share).
  function forbidden(s, unit, what) {
    const side = unit?.side;
    return (side && s?.rivalBinds?.[side]?.[what]) || null;
  }
  function refuses(s, a, action, abilityDef) {
    if (!s?.rivalBinds || !a || !action) return null;
    const binds = { rites: forbidden(s, a, "rites"), summons: forbidden(s, a, "summons"), ultimates: forbidden(s, a, "ultimates") };
    const t = action.type, def = abilityDef || null;
    if (binds.rites && RITE_ACTS.has(t)) return FORBID_TEXT.rites(binds.rites.label);
    if (binds.summons && (CALL_ACTS.has(t) || (def && ["summon", "dreamSpace"].includes(def.effect)) || (t === "playCard" && action.cardKind === "summon"))) return callText(t, def, binds.summons.label);
    if (binds.ultimates && (def?.tier === "ultimate" || t === "orderSummonUltimate")) return FORBID_TEXT.ultimates(binds.ultimates.label);
    return null;
  }
  // RA2 mercy: a hit from the bound side on a unit of the aim's own side cannot take it below 1 LF.
  function merciful(s, src, tgt) {
    if (!src || !tgt || src.id === tgt.id) return null;
    const m = s?.rivalBinds?.[src.side]?.mercy;
    return m && tgt.side === m.side ? m : null;
  }

  function bump(s, holderId, aimId, n = 1, H) {
    if (!s || s.outcome || s.vignette || inHeartCourt(s)) return null;
    const aim = (s.rivalAims || []).find((a) => !a.fired && !a.closed && a.holder === holderId && a.id === aimId);
    if (!aim) return null;
    const holder = s.actors?.[holderId];
    if (!holder || holder.defeated) { aim.closed = true; return null; }
    if (isStunned(holder) || underTruce(s, holder)) return aim;
    const add = Math.max(0, Number(n) || 0);
    if (!add) return aim;
    aim.progress = Math.min(aim.need, aim.progress + add);
    logLine(s, H, { kind: "rivalAim", actor: holder.id, aimId: aim.id, text: `${holder.name}'s aim: ${aim.label} ${aim.progress}/${aim.need}.` });
    if (aim.progress >= aim.need) fireConsequence(s, aim, holder, H);
    return aim;
  }

  function roundEnd(s, H) {
    if (!s || s.outcome || s.vignette || inHeartCourt(s)) return;
    for (const aim of (s.rivalAims || [])) {
      if (aim.fired || aim.closed) continue;
      const holder = s.actors?.[aim.holder];
      if (!holder || holder.defeated) { aim.closed = true; continue; }
      aim.side = holder.side;
      if (isStunned(holder) || underTruce(s, holder)) {
        logLine(s, H, { kind: "rivalAim", actor: holder.id, aimId: aim.id, text: `${aim.label} held back this round.` });
        continue;
      }
      if (aim.kind === "count") continue;
      let advance = false;
      if (aim.kind === "hold") {
        if (!Array.isArray(aim.tile)) {
          if (!aim.missingLogged) { aim.missingLogged = true; logLine(s, H, { kind: "rivalAim", actor: holder.id, aimId: aim.id, text: `${aim.label} waits for its tile.` }); }
          continue;
        }
        const nearTile = dist(holder.x, holder.y, aim.tile[0], aim.tile[1]) <= 1;
        const foeAdj = Object.values(s.actors || {}).some((u) => u && !u.defeated && !u.escaped && !u.notArrived && u.side !== holder.side && u.side !== "civilian" && u.side !== "bystander" && dist(u.x, u.y, holder.x, holder.y) <= 1);
        advance = nearTile && !foeAdj;
      } else if (aim.kind === "channel") {
        const channeled = s.rivalAimRound?.channeled?.[`${holder.id}:${aim.id}`] === s.round;
        const hitTaken = s.rivalAimRound?.hit?.[holder.id] === s.round;
        advance = channeled && !hitTaken;
      } else if (aim.kind === "deliver") {
        const tok = typeof aim.token === "string" ? s.actors?.[aim.token] : null;
        if (!Array.isArray(aim.tile) || !tok || tok.defeated) {
          if (!aim.missingLogged) { aim.missingLogged = true; logLine(s, H, { kind: "rivalAim", actor: holder.id, aimId: aim.id, text: `${aim.label} waits for its token and exit.` }); }
          continue;
        }
        const curDist = dist(tok.x, tok.y, aim.tile[0], aim.tile[1]);
        advance = aim.lastDist != null && curDist < aim.lastDist;
        aim.lastDist = curDist;
      } else if (aim.kind === "untouched") {
        advance = s.rivalAimRound?.hit?.[holder.id] !== s.round;
      }
      if (advance) {
        aim.progress = Math.min(aim.need, aim.progress + 1);
        logLine(s, H, { kind: "rivalAim", actor: holder.id, aimId: aim.id, text: `${holder.name}'s aim: ${aim.label} ${aim.progress}/${aim.need}.` });
        if (aim.progress >= aim.need) fireConsequence(s, aim, holder, H);
      } else {
        logLine(s, H, { kind: "rivalAim", actor: holder.id, aimId: aim.id, text: `${aim.label} held back this round.` });
      }
      if (s.outcome) break;
    }
  }

  // Design-Build DB2 (claude-architect-engineer-spec 2.4): the topping-out clock. Count aims skip
  // roundEnd, so the round's environment step calls this (turns.js) and it calls bump itself.
  function designBuildStep(s, H) {
    if (!s || s.outcome || s.vignette || inHeartCourt(s) || s.preview) return null;
    const aim = (s.rivalAims || []).find((a) => !a.fired && !a.closed && a.id === "toppingOut");
    if (!aim) return null;
    const here = (u) => !!u && !u.defeated && !u.notArrived && !u.escaped;
    const arch = s.actors?.[aim.holder];
    if (!arch || !here(arch)) { aim.closed = true; return null; }   // T12: with the Architect defeated, the aim closes
    const eng = Object.values(s.actors || {}).find((u) => here(u) && u.id !== arch.id && u.side === arch.side && u.character === "engineer");
    if (!eng) return aim;   // T12: with the Engineer defeated, the count stops (no pair)
    const walls = (s.arena?.objects || []).filter((o) => o && o.type === "draftedWall" && (o.hp ?? 1) > 0);
    if (walls.length < 3) return aim;
    const onSite = walls.some((o) => dist(eng.x, eng.y, o.x, o.y) <= 1);
    if (!onSite) return aim;
    return bump(s, arch.id, "toppingOut", 1, H);
  }

  return {
    MAX_AIMS,
    MAX_REINFORCE_WAVE,
    KINDS,
    CONSEQUENCES,
    validateRow,
    canPlayerReach,
    register,
    battleStart,
    onArrival,
    noteChannel,
    noteHit,
    bump,
    roundEnd,
    designBuildStep,
    fireConsequence,
    FORBIDS,
    forbidden,
    refuses,
    merciful,
    openAims,
    observeCard,
    injectObserve,
    hudLines,
    FORBID_TEXT,
  };
});
