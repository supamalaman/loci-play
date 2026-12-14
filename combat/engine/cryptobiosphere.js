"use strict";
// Cryptobiosphere CB2 (claude-cryptobiosphere-spec §3.2–3.4). The land's first answer: a wild boss that
// arrives when the CB1 stir call succeeds. Installed by engine.js with H. Arrival lives in landRound;
// round ticks, leave, Gaia side-change, spore/root/curl/knit resolve, and the earth-unit defeat wound
// live here so engine.js keeps its room (T-ER1-2).
(function (root, install) {
  if (typeof module === "object" && module.exports) module.exports = install;
  else (root.ConceptCombatEngineParts = root.ConceptCombatEngineParts || {}).cryptobiosphere = install;
})(typeof self !== "undefined" ? self : this, function install(H) {
  return (function () {
    const { log, hit } = H;
    const BOSS = "cryptobiosphere";
    const ID = "cryptobiosphere-emerged";
    const live = (u) => !!u && !u.defeated && !u.escaped && !u.notArrived;
    const L = () => H.bossRules?.data?.land;
    const B = () => H.bossRules?.data?.bosses?.[BOSS] || {};
    const FIGHTING = ["player", "enemy"];
    const st = (u) => (u.status ||= {});
    const M = (key) => `boss_${BOSS}_${key}`;
    // engine.js installs every boss move with the area's radius as its range, no ΦF price and "damage" or "guard" as its effect.
    // Reach and price come back from boss-data here (engine.js keeps its room); what each move does is matched by id in resolve.
    for (const [key, src] of Object.entries(B().abilities || {})) { const m = H.C?.abilities?.[M(key)]; if (m) Object.assign(m, { range: src.range, cost: src.cost || 0 }); }
    const VEIL = 10, REACH = 3, PER_WOUND = 4, CAP = 16;   // Spore Veil's AP; Slow Ages' reach, damage a wound and cap (PROVISIONAL)
    const near = (s, g, u) => H.dist(s, g.x, g.y, u.x, u.y) <= REACH;
    const stirAt = (s) => { const R = L() || {}, tp = H.siteTemper?.(s) || {}; return tp.stirAt ?? Math.round((tp.warnAt || R.warnAt || 15) * (R.stirShare ?? 0.5)); };
    const sweep = (s, g) => { s.terrainEffects = (s.terrainEffects || []).filter((e) => !(e.kind === "cryptoSpore" && e.owner === g.id)); };
    const scarsNear = (s, g) => (s.land?.scars || []).filter(([x, y]) => near(s, g, { x, y }));
    const wounders = (s, g) => Object.values(s.actors).filter((u) => live(u) && FIGHTING.includes(u.side) && u.side !== g.side && near(s, g, u) && (s.land?.ledger?.[u.id] || 0) > 0);
    const Crypto = {
      is: (u) => !!u && u.boss === BOSS,
      netted: (u) => u?.status?.hyphalNet?.expiresAt > u?.ownerTurns,   // actions.js moveRefusal and queries.js moveOptions: no walking
      present(s) { return Object.values(s.actors || {}).find((u) => Crypto.is(u) && live(u)) || null; },
      // Free living tile nearest a point: open, not blocked, plant or soil tagged (the crust lives there).
      livingOpen(s, from) {
        const T = H.C?.tiles || {};
        const living = (x, y) => {
          const ch = s.arena?.map?.[y]?.[x];
          const tags = (T[ch] || T["."] || {}).tags || [];
          return tags.includes("plant") || tags.includes("soil");
        };
        const open = (x, y) => H.inside(s, x, y) && !H.tileAt(s, x, y).blocksMove && !H.actorAt(s, x, y) && !H.barrierAt?.(s, x, y)
          && !(s.arena.objects || []).some((o) => o.x === x && o.y === y && o.blocksMove) && living(x, y);
        const ox = from?.x ?? 0, oy = from?.y ?? 0;
        for (let r = 0; r <= Math.max(s.arena.w, s.arena.h); r++) {
          const ring = [];
          for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
            const x = ox + dx, y = oy + dy;
            if (open(x, y)) ring.push([x, y]);
          }
          ring.sort((a, b) => (Math.abs(a[0] - ox) + Math.abs(a[1] - oy)) - (Math.abs(b[0] - ox) + Math.abs(b[1] - oy)) || a[1] - b[1] || a[0] - b[0]);
          if (ring.length) return ring[0];
        }
        // Fallback: any open tile near the ledger top (maps with no living tags still need a seat).
        const anyOpen = (x, y) => H.inside(s, x, y) && !H.tileAt(s, x, y).blocksMove && !H.actorAt(s, x, y) && !H.barrierAt?.(s, x, y);
        for (let r = 0; r <= Math.max(s.arena.w, s.arena.h); r++) {
          const ring = [];
          for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
            const x = ox + dx, y = oy + dy;
            if (anyOpen(x, y)) ring.push([x, y]);
          }
          ring.sort((a, b) => (Math.abs(a[0] - ox) + Math.abs(a[1] - oy)) - (Math.abs(b[0] - ox) + Math.abs(b[1] - oy)) || a[1] - b[1] || a[0] - b[0]);
          if (ring.length) return ring[0];
        }
        return null;
      },
      prey(s) {
        const st = s.land || {}, own = Crypto.present(s)?.side;   // beside Gaia it has a side, and hunts the other
        const ranked = Object.entries(st.ledger || {}).map(([id, w]) => ({ u: s.actors[id], w }))
          .filter((x) => x.u && FIGHTING.includes(x.u.side) && live(x.u) && x.u.side !== own)
          .sort((a, b) => b.w - a.w || (a.u.id < b.u.id ? -1 : 1));
        if (ranked[0]) return ranked[0].u;
        const sides = Object.entries(st.sides || {}).filter(([side]) => side !== own).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
        if (sides[0]) {
          const side = sides[0][0];
          return Object.values(s.actors).find((u) => u.side === side && live(u)) || null;
        }
        return null;
      },
      arrive(s) {
        if (Crypto.present(s) || s.outcome) return null;
        const row = B(), prey = Crypto.prey(s);
        const at = Crypto.livingOpen(s, prey || s.actors.player || Object.values(s.actors)[0]);
        if (!at) return null;
        const base = s.actors.player || Object.values(s.actors)[0];
        const g = H.freshBody(base, s);
        const abilityIds = (H.C?.characters?.[`boss-${BOSS}`]?.bossAbilityIds || []).slice();
        Object.assign(g, {
          id: ID, character: `boss-${BOSS}`, boss: BOSS, landArrival: true, side: "wild", controller: "ai", ai: "boss", posture: "aggressive",
          permanentAlly: false, selectedConfig: null, category: null, traits: [], passives: {}, abilities: Object.keys(row.abilities || {}),
          aiAbilities: null, learned: [], x: at[0], y: at[1], maxLF: row.lf || 80, lf: row.lf || 80,
          pf: s.rules.maxPF, maxPF: s.rules.maxPF, ultimateCharge: 0, conditions: {},
          reserve: [], reserveSlots: 0, pendingSwap: null, lens: {}, inventory: [], inventoryCapacity: 0, beads: [],
          form: null, summon: null, communed: null, dream: null, tempo: 0, tempoCapacity: 0, bankedTempo: 0, tempoDebt: 0,
          tempoSpent: 0, actionsThisTurn: 0, reaction: s.rules.reactionsPerRound, ownerTurns: 0, lastRecoverTurn: -99,
          moved: false, acted: false, guardUsedThisTurn: false, defeated: false, notArrived: false, escaped: false, knockedOut: false,
          sprite: "cryptobiosphere", name: row.name || "Cryptobiosphere", size: row.size || { w: 1, h: 1 },
          bossAbilityIds: abilityIds, immune: (row.immune || ["poison"]).slice(), noXp: true, noLoot: true,
          status: Object.fromEntries(Object.keys(base.status || {}).map((k) => [k, null])),
        });
        if (prey) { g.forceTarget = prey.id; g.forceTargetUntil = 999; g.hunting = prey.id; }
        s.actors[ID] = g;
        if (!s.order.includes(ID)) s.order.splice(s.turnIndex + 1, 0, ID);
        s.disclosures[ID] = {}; s.knowledge[ID] = {};
        if (s.observedAbilities) s.observedAbilities[ID] = [];
        for (const other of Object.keys(s.actors)) if (other !== ID) {
          (s.knowledge[other] ||= {})[ID] ||= { secondary: false, lens: false, abilities: {} };
          s.knowledge[ID][other] = { secondary: true, lens: true, abilities: {} };
        }
        const st = (s.land ||= {});
        st.crypto = { id: ID, spawnRound: s.round, calm: 0 };
        st.called = true;
        log(s, { kind: "cryptobiosphere", actor: ID, tiles: [at], text: "Something old and slow rises out of the broken ground.",
          why: [`The land's stir call succeeded; ${g.name} hunts whoever wounded the ground most.`] });
        return ID;
      },
      leave(s, why) {
        const g = Crypto.present(s); if (!g) return;
        sweep(s, g);
        g.defeated = true; g.escaped = true; g.noXp = true; g.tempo = 0; g.leaveReason = why || "calm";
        if (s.land?.crypto) s.land.crypto.gone = true;
        log(s, { kind: "cryptobiosphere", actor: g.id, text: "The Cryptobiosphere settles back into the soil.",
          why: [why === "rounds" ? "Six rounds on the field." : why === "gaia" ? "It came to stand with Gaia, and she is gone." : "The land's wounds fell below the stir line for two round starts."] });
      },
      onGaia(s, gaia) {
        const g = Crypto.present(s); if (!g || !gaia) return;
        g.side = gaia.side;
        g.allySide = gaia.allySide || gaia.side;
        if (gaia.side === "wild") { g.forceTarget = gaia.forceTarget || g.forceTarget; }
        log(s, { kind: "cryptobiosphere", actor: g.id, target: gaia.id, text: `${g.name} turns with Gaia.`,
          why: ["It stands on her side for as long as she is here."] });
      },
      onDefeat(s, tgt, src) {
        if (!Crypto.is(tgt) || s.preview) return;
        if (s.land?.crypto) s.land.crypto.gone = true;
        sweep(s, tgt);
        tgt.noXp = true; tgt.noLoot = true;
        // Earth-unit wound on the feller (D7): can bring Gaia. Once a battle — st.called stays true so no re-call.
        const scar = src && FIGHTING.includes(src.side) ? H.landWound?.(s, src, "earthUnit", 1, [[tgt.x, tgt.y]]) : 0;
        log(s, { kind: "cryptobiosphere", actor: tgt.id, target: src?.id, text: `${tgt.name} falls back into the dirt.`,
          why: [`${scar ? `Felling it scars the land (+${scar} wounds). ` : ""}It pays no loot or XP.`] });
      },
      tick(s) {
        // Arrive when CB1's call flag is set and nothing is on the field yet.
        if (s.land?.called && !s.land?.crypto && !Crypto.present(s) && !s.land?.gaia) Crypto.arrive(s);
        const g = Crypto.present(s);
        const st = s.land;
        if (!g || !st?.crypto || !L()) return;
        const gaia = st.gaia && s.actors[st.gaia]; if (live(gaia) && g.side !== gaia.side) Crypto.onGaia(s, gaia);   // she turned on everyone, or back: it turns with her
        // Retarget each round: standing ledger top, then top side.
        const prey = Crypto.prey(s);
        g.forceTarget = g.hunting = prey?.id || null; g.forceTargetUntil = prey ? 999 : 0;   // nobody on the other side broke the ground: it fights as it finds them
        // Calm / six-round leave.
        if ((st.wounds || 0) < stirAt(s)) st.crypto.calm = (st.crypto.calm || 0) + 1;
        else st.crypto.calm = 0;
        if (st.crypto.calm >= 2) { Crypto.leave(s, "calm"); return; }
        if (s.round >= (st.crypto.spawnRound || 0) + 6) { Crypto.leave(s, "rounds"); return; }
        // Gaia left: it leaves with her.
        if (st.gaia && (!s.actors[st.gaia] || s.actors[st.gaia].defeated || s.actors[st.gaia].escaped)) Crypto.leave(s, "gaia");
      },
      turnStart(s, a) {
        if (!live(a)) return;
        if (s.terrainEffects?.some((e) => e.kind === "cryptoSpore" && !live(s.actors[e.owner]))) s.terrainEffects = s.terrainEffects.filter((e) => e.kind !== "cryptoSpore" || live(s.actors[e.owner]));   // spores go with whoever laid them: a fallen caster's turns no longer count them down
        for (const e of s.terrainEffects || []) {
          const g = e.kind === "cryptoSpore" && s.actors[e.owner];
          if (!g || g.id === a.id || g.ownerTurns >= e.expiresAt || !e.tiles.some(([x, y]) => x === a.x && y === a.y)) continue;
          const lost = Math.min(a.tempo || 0, VEIL);
          a.tempo -= lost;
          log(s, { kind: "cryptobiosphere", actor: a.id, text: `${a.name} breathes spores: ${lost} fewer AP this turn.`,
            why: [`Spore Veil: starting a turn inside the patch costs ${VEIL} AP.`] });
        }
      },
      // Its four moves that are not a blow, for whoever casts them (the Student learns a boss's move by seeing it).
      // True when one was resolved here; Crust Slam goes on to the ordinary damage.
      resolve(s, a, inst) {
        if (!inst) return null;
        if (inst.ability === M("sporeVeil")) {
          const tiles = (inst.tiles || []).map((t) => t.slice());
          sweep(s, a);   // one patch at a time
          s.terrainEffects.push({ id: `crypto-spore-${++s.seq}`, kind: "cryptoSpore", label: "Spore Veil", owner: a.id, tiles, expiresAt: a.ownerTurns + 2 });
          log(s, { kind: "cryptobiosphere", actor: a.id, tiles, text: `${a.name} lays a Spore Veil.`, why: [`For two rounds, a fighter who starts a turn inside loses ${VEIL} AP.`] });
          return true;
        }
        if (inst.ability === M("hyphalNet")) {
          const t = (inst.tiles || []).map(([x, y]) => H.actorAt(s, x, y)).find((u) => live(u) && u.id !== a.id && u.side !== a.side);
          if (!t) { log(s, { kind: "miss", actor: a.id, text: "The Hyphal Net closes on nothing." }); return true; }
          st(t).hyphalNet = { label: "Hyphal Net", owner: t.id, expiresAt: t.ownerTurns + 2 };   // through its next turn; not `rooted`, which would also stop jumps and pushes
          log(s, { kind: "cryptobiosphere", actor: a.id, target: t.id, text: `${t.name} is caught in a Hyphal Net.`, why: ["Cannot walk on its next turn; jumps and pushes still move it."] });
          return true;
        }
        if (inst.ability === M("conglobate")) {
          st(a).lawsProtection = { label: "Conglobate", owner: a.id, expiresAt: a.ownerTurns + 1, multiplier: Math.min(0.5, a.status.lawsProtection?.expiresAt > a.ownerTurns ? a.status.lawsProtection.multiplier : 1) };
          log(s, { kind: "cryptobiosphere", actor: a.id, text: `${a.name} curls: half damage until its next turn.`, why: ["Conglobate."] });
          return true;
        }
        if (inst.ability === M("slowAges")) {
          const floor = stirAt(s), scars = scarsNear(s, a), hurt = wounders(s, a), before = s.land?.wounds || 0;
          const healed = scars.slice(0, Math.max(0, Math.ceil(before - floor)));   // one wound a tile, and never below the stir line
          if (healed.length) { s.land.wounds = Math.max(floor, Math.round((before - healed.length) * 10) / 10); s.land.scars = s.land.scars.filter((x) => !healed.includes(x)); }
          log(s, { kind: "cryptobiosphere", actor: a.id, tiles: healed, text: `${a.name} knits ${healed.length} broken tile${healed.length === 1 ? "" : "s"}: the land's wounds go from ${before} to ${s.land?.wounds || 0}.`,
            why: [`Slow Ages: one wound for each broken tile within ${REACH}, never below ${floor}.`] });
          for (const u of hurt) hit(s, a, u, inst, Math.min(CAP, Math.round(PER_WOUND * s.land.ledger[u.id])), [`The ground remembers: ${PER_WOUND} for each wound ${u.name} caused, ${CAP} at most.`], { label: "Slow Ages" });
          return true;
        }
        return null;
      },
      // ai.js: when to use the four. The ordinary scorer keeps walking and slamming (aiAbilities), because it prices a move by its damage.
      aiAction(s, a) {
        if (!Crypto.is(a) || !live(a)) return null;
        a.aiAbilities = [M("crustSlam")];
        const go = (key, at) => { const act = { type: "ability", actor: a.id, ability: M(key), target: at }; return H.apply(s, act, { preview: true }).ok ? act : null; };
        const foes = Object.values(s.actors).filter((u) => live(u) && FIGHTING.includes(u.side) && u.side !== a.side).sort((p, q) => H.dist(s, a.x, a.y, p.x, p.y) - H.dist(s, a.x, a.y, q.x, q.y));
        const prey = s.actors[a.forceTarget] || foes[0], d = live(prey) && prey.side !== a.side ? H.dist(s, a.x, a.y, prey.x, prey.y) : Infinity;
        if (wounders(s, a).length || (scarsNear(s, a).length && s.land.wounds > stirAt(s))) { const act = go("slowAges", [a.x, a.y]); if (act) return act; }
        if (d > 1 && d < Infinity && !(Crypto.netted(prey))) { const act = go("hyphalNet", [prey.x, prey.y]); if (act) return act; }
        if (d < Infinity && !(s.terrainEffects || []).some((e) => e.kind === "cryptoSpore" && e.owner === a.id && a.ownerTurns < e.expiresAt)) { const act = go("sporeVeil", [prey.x, prey.y]); if (act) return act; }
        const slam = H.C.abilities[M("crustSlam")].tempoCost, curled = a.status?.lawsProtection?.expiresAt > a.ownerTurns;
        if (a.lf < a.maxLF / 2 && !curled && (d > 1 || a.tempo < slam + H.C.abilities[M("conglobate")].tempoCost)) return go("conglobate", [a.x, a.y]);   // hurt, and its last act of the turn
        return null;
      },
    };
    return { Cryptobiosphere: Crypto };
  })();
});
