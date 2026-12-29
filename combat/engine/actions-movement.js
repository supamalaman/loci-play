"use strict";
// Actions, the movement family: fleeBattle, astralProject, astralReturn, move, jump, climb, disengage.
// Split out of actions.js on 2026-11-11 (tools/split-actions.mjs, action seams A2; the map is tools/action-families.json,
// the lookup docs/action-families.md). Not a module in its own right and not in engine.js's ENGINE_PARTS: actions.js
// installs it with the host object H and K, the names actions.js has in its own scope (K.handlers is the action table).
// It adds its handlers to that table, and refuses an action type that is already there. Function bodies are exactly as
// they were in actions.js. To add an action to this family: write its handler below and take any new name from H or K.
(function (root, install) {
  if (typeof module === "object" && module.exports) module.exports = install;
  else (root.ConceptCombatEngineParts = root.ConceptCombatEngineParts || {}).actionsMovement = install;
})(typeof self !== "undefined" ? self : this, function install(H, K) {
  return (function () {
    const { C, ClassRuntime, DIRS, Sealing, Vows, applyEntryEffects, applyFall, barrierAt, classH, currentId, dist, endTurn, fleeBattle, footprint,
      hasSight, heightAt, hit, inside, key, log, moveBudgetFor, onEdge, paths, presidentRules, presidentUnits, settleHomeward, spendTempo,
      strikeTarget, syncPickup, tileAt, unitAt, vegetation } = H;
    const { Orders, applyTerrainEvents, climbCost, climbOptions, engineArena, footOpen, grappled, isKraken, jumpCost, moduleArena, moveCost,
      moveRefusal, movementTempoCost, provokeOpportunity, sized, waterAt } = K;
    // Running off the map is moving on your own feet (R-20261219-59), so whatever holds a body holds a routed one at the edge too. A
    // promise to stand still is not a hold: a sworn Rooted (vows/vows.js) is not asked, and a Binding Term (class-runtime.js) is set
    // aside. The computer asks this before it runs (engine/ai.js reads it as H.fleeHold), or it would try the same step all turn.
    const fleeHold = H.fleeHold = (s, a) => (H.Cryptobiosphere?.netted(a) ? `${a.name} is caught in a Hyphal Net and cannot walk this turn.` : H.bodyHold(s, a) || H.States?.refusesKind(s, a, "move")
      || ClassRuntime?.beforeMove(s, { ...a, status: { ...a.status, vow: null } }, classH()) || null);
    const family = {
      fleeBattle(s, a) {   // C8: only a routed unit standing on the edge of the map
        if (!a.routed) return "Only a routed unit flees.";
        if (s.film) return "The set is enclosed: there is nowhere to run.";   // Mala, 2026-10-19: no exits but CUT, ruin, or the twelfth take
        if (!onEdge(s, a)) return "It has not reached the edge of the map.";
        if (a.soulOf) { const err = H.returnSoul(s, a, "flee"); if (err) return err; if (!s.outcome && currentId(s) === a.id) endTurn(s); return; }   // a soul that breaks does not leave the battle: it wakes in its body
        { const held = fleeHold(s, a); if (held) return held; }   // held, rooted or wrapped: the edge is one step too far
        fleeBattle(s, a); H.deepDeathCheck?.(s); for (const e of (Sealing?.onSealerDown?.(s, a) || [])) log(s, { kind: "seal", actor: e.foe, text: e.text }); if (!s.outcome && currentId(s) === a.id) endTurn(s);   // W2.3: a fled sealer's binds drop; BD1: fleeing opener closes deep map
      },
      // Sunken Ruins BD1 (R-20261111-31, -32, -37): battle dive into a sealed underwater pocket, and surfacing at the rope.
      dive(s, a) {
        const R = s.rules.dive; if (!R) return "Diving is unavailable.";
        const no = H.diveValidate(s, a); if (no) return no;
        const spend = spendTempo(s, a, R.ap, "Dive"); if (spend) return spend;
        H.diveEnter(s, a);
      },
      surface(s, a) {
        if (!s.rules.dive) return "Diving is unavailable.";
        return H.surfaceActor(s, a);
      },
      // Sunken Ruins BD3 (R-20261124-02, 6.6): read a ruin's question and take its find below.
      readSite(s, a, act) {
        const R = s.rules.dive; if (!R) return "Reading is unavailable.";
        const no = H.ruinsReadValidate(s, a, act.site); if (no) return no;
        const spend = spendTempo(s, a, R.readAp ?? 20, "Read"); if (spend) return spend;
        return H.ruinsReadApply(s, a, act.site, act.choice);
      },
      takeFind(s, a, act) {
        const R = s.rules.dive; if (!R) return "Taking is unavailable.";
        const no = H.ruinsTakeValidate(s, a, act.site); if (no) return no;
        const spend = spendTempo(s, a, R.takeAp ?? 10, "Take"); if (spend) return spend;
        return H.ruinsTakeApply(s, a, act.site);
      },
      // Astral projection (pocket model, Mala 2026-10-24): a ritual. The soul leaves the body for the
      // sealed pocket east of the world and fights there as its own fighter on its SF bar. The body lies
      // soulless; projecting ends the body's turn. Mirrors of every enemy and creature coalesce on entry.
      astralProject(s, a, act) {
        const R = s.rules.astral; if (!R) return "Astral projection is unavailable.";
        const no = H.astralProjectValidate(s, a); if (no) return no;
        const spend = spendTempo(s, a, R.ap, "Astral projection"); if (spend) return spend;
        H.projectSoul(s, a);
      },
      // The only exit anyone chooses: the soul must stand on the astral portal tile. Free.
      astralReturn(s, a, act) {
        if (!s.rules.astral) return "Astral projection is unavailable.";
        if (!a.soulOf) return "Only a projected soul returns through the portal.";
        return H.returnSoul(s, a, "portal");
      },
      move(s, a, act) {
        { const refused = moveRefusal(s, a, act); if (refused) return refused; }   // the reasons a unit cannot move at all, shared with Scramble
        const [tx, ty] = act.to || [];
        if (isKraken(a) && tx != null && !H.bodyWet(s, a, tx, ty)) return "The kraken cannot leave the water.";
        if((a.committed?.noRetreat||a.promise?.surrender==="retreat")&&presidentRules&&!presidentRules.canMove({...presidentUnits(s).find(u=>u.id===a.id),committed:{noRetreat:true}},{x:tx,y:ty},presidentUnits(s).filter(u=>u.side!==a.side)))return "Your commitment has surrendered retreat: that move would increase your distance from the nearest enemy.";
        const baseBudget = H.Injury.moveBudget(s, a, moveBudgetFor(s, a) - (a.pathwayPromise ? 2 : 0));   // the homeward extra sits on top of the legs-adjusted base
        const budget = H.Injury.moveBudget(s, a, moveBudgetFor(s, a)), moveMap = H.movePaths(s, a, budget), route = moveMap.pathTo(tx, ty);   // Injury: the move action reads the same legs budget as moveOptions (wounded −1, maimed 0)
        if (!route || route.length < 2) return H.gateRefusal(s, a, budget, tx, ty) || H.stopRefusal(s, a, tx, ty) || `Not reachable within ${budget} move points.`;   // SA4b2: a tile the gate cut off says so
        { const wet = H.wetEnd(s, a, tx, ty); if (wet) return wet; }   // True Super Speed: a runner who cannot swim crosses deep water but does not stop on it
        const from = [a.x, a.y], spent = moveMap.dist.get(key(tx, ty)), gate = H.gateStops(s, a);   // SA4b2: the gate tiles, read before the walk
        if (a.pathwayPromise && spent > baseBudget && dist(s, tx, ty, a.pathwayPromise.x, a.pathwayPromise.y) >= dist(s, a.x, a.y, a.pathwayPromise.x, a.pathwayPromise.y)) return "The extra homeward movement is only available when this move reduces distance to the declared destination.";
        const dir = H.directiveLive(s, a);   // destination directives (machine P2): a live directive names the next endpoint
        const dirOpen = dir && H.directiveDestOpen(s, a, dir.dest);
        const dirObeys = dir && tx === dir.dest[0] && ty === dir.dest[1];
        if (dirOpen && !dirObeys && !act.defyDirective) return `${a.name} must move to (${dir.dest[0]},${dir.dest[1]})${dir.label ? ` (${dir.label})` : ""}.`;
        if (dirOpen && !dirObeys && dir.defyCost == null) return `${a.name} cannot defy ${dir.label || "the directive"}.`;
        const moveCost = movementTempoCost(s, a, route) + (dirOpen && !dirObeys ? dir.defyCost : 0);
        const spendError = spendTempo(s, a, moveCost, "Move"); if (spendError) return spendError;
        H.consumeMoveMods(s, a, route);   // movement money (machine P1): a paid move spends once-mods
        ClassRuntime?.fox?.flankStep(s, a, route, (r) => movementTempoCost(s, a, r), H);   // Flanking Order (FS1): the first step toward the objective is refunded
        if (H.waterRunner(s, a)) a.waterRunning = true;   // True Super Speed: deep tiles crossed mid-run start no drowning (conditions.js refreshWaterDrowning)
        a.moved = true; a.movedRound = s.round; delete a.status.sampleTray; a.walkedThisTurn = (a.walkedThisTurn || 0) + route.length - 1; const traversed = [from];
        const hovering = H.DragonMoves?.hovering(a);
        for (const [x, y] of route.slice(1)) {
          const prev = [a.x, a.y]; a.x = x; a.y = y; traversed.push([x, y]);
          if (a.conditions?.enraged?.shed) H.KaijuMoves.stepped(a);
          if (H.hasTrait(a, "slimeBody") && !(ClassRuntime && ClassRuntime.flies(a))) H.seedSlime(s, a, prev[0], prev[1]);
          if (!hovering && H.slimeAt?.(s, x, y, a.id) && H.coatSlimed?.(s, a)) log(s, { kind: "status", actor: a.id, text: `${a.name} is slimed by the trail: movement halved; Strikes, items and most techniques cost half again as much.` });   // Snail Knight K3: stepping in slime coats a non-owner
          const drop = heightAt(s, prev[0], prev[1]) - heightAt(s, x, y);
          if (!hovering && drop > 0) applyFall(s, a, a, heightAt(s, prev[0], prev[1]), heightAt(s, x, y), true, "walking");
          applyEntryEffects(s, a, a, x, y, "enters", prev);
          if (a.awakened && !a.defeated) {   // Tsukumogami trample: walkable objects on newly-entered tiles take objectDamagePerTile
            const was = new Set(footprint({ ...a, x: prev[0], y: prev[1] }).map(([qx, qy]) => qx + "," + qy));
            for (const [qx, qy] of footprint(a)) {
              if (was.has(qx + "," + qy)) continue;
              const o = (s.arena.objects || []).find((q) => q.x === qx && q.y === qy);
              const per = o && !o.protected ? vegetation?.data?.rules?.collision?.objectDamagePerTile || 0 : 0;
              if (!per) continue;
              const r = vegetation.damageObject(moduleArena(s.arena), o.id, per, { from: prev, channel: "nigredo" });
              s.arena = engineArena(r.arena); applyTerrainEvents(s, a, r.events);
              log(s, { kind: "trample", actor: a.id, tiles: [[qx, qy]], text: `${a.name} tramples ${vegetation.label(o)}.` });
            }
          }
          // The entry hook can leave a find in place when This Statement Is False refuses gold.
          if (!a.defeated && syncPickup && !H.States?.goldBlockedHere?.(s, a)) syncPickup(s, a);
          if (a.defeated) break;
          if (!H.Kaipo?.is(a)) provokeOpportunity(s, a, prev, [x, y]);   // nobody swings at Kaipo
          if (a.defeated) break;
          H.HeldFire?.crossed(s, a, prev, from);   // Held Fire's watched tile: read at every step, so walking through it counts
          if (a.defeated) break;
        }
        if (!a.defeated && gate?.has(key(a.x, a.y))) log(s, { kind: "status", actor: gate.get(key(a.x, a.y)).id, target: a.id, text: `Gate Stands: ${a.name} walks up to ${gate.get(key(a.x, a.y)).name} and stops.`, why: ["A walk that steps next to the Tofu Warden ends there."] });
        delete a.waterRunning;   // True Super Speed: the run is over; wherever it ended, water counts again
        if (a.awakened && a.awakened.size >= 3 && !a.defeated) {   // Tsukumogami: a size-3 footfall staggers every unit it ends beside, like a slam
          const tiles = footprint(a), near = new Set();
          for (const [qx, qy] of tiles) for (const [dx, dy] of DIRS) near.add((qx + dx) + "," + (qy + dy));
          for (const u of Object.values(s.actors)) {
            if (u.id === a.id || u.defeated || !footprint(u).some(([qx, qy]) => near.has(qx + "," + qy))) continue;
            if (H.eatShock(s, u, "stagger")) continue;
            u.status.stagger = { label: "Stagger", owner: u.id, expiresAt: u.ownerTurns + (H.staggerTurns?.(s, u) ?? 1) };
            if (u.id === (s.modeSetup?.hero || "player")) (s.dreamRecent ||= {}).heroStaggered = true;   // Last Span counts it, by the dream's ledge rule
            log(s, { kind: "stagger", actor: a.id, target: u.id, text: `${a.name}'s footfall staggers ${u.name}.` });
          }
        }
        if(!a.defeated&&!H.Kaipo?.is(a)&&a.side!=="bystander")for(const hunter of Object.values(s.actors)){
          const ambush=hunter.status.ambush;
          if(!ambush||ambush.expiresAt<=hunter.ownerTurns||hunter.side===a.side||ambush.hit?.includes(a.id)||H.Christmas?.holds(s,hunter,a))continue;
          if(dist(s,from[0],from[1],hunter.x,hunter.y)>dist(s,a.x,a.y,hunter.x,hunter.y)){
            ambush.hit||=[];ambush.hit.push(a.id);
            hit(s,hunter,a,{ability:"feignedRetreat",name:"Feigned Retreat",concept:"deception",delivery:"contact",damageType:"albedo",tier:"refined"},ambush.potency,["The opponent ended a move closer during the ambush window."]);
          }
        }
        H.HeldFire?.entered(s,a,from);   // Aya's mercy watch and Safe Passage (engine/held-fire.js)
        if(!a.defeated&&ClassRuntime?.arctic)ClassRuntime.arctic.lineEnd(s,a,classH());   // the Arctic Guardian's frost line (AG1): the end of a walk inside it takes the bite
        if(!a.defeated&&!H.Kaipo?.is(a)&&a.side!=="bystander")for(const watcher of Object.values(s.actors)){   // Overwatch (Muse-2): a foe stepping from outside to inside the watched ring eats the snapshot
          const ow=watcher.status.overwatch;
          if(!ow||ow.source||ow.expiresAt<=watcher.ownerTurns||watcher.defeated||watcher.side===a.side||watcher.id===a.id||H.Christmas?.holds(s,watcher,a))continue;
          if(dist(s,from[0],from[1],watcher.x,watcher.y)<=ow.range||dist(s,a.x,a.y,watcher.x,watcher.y)>ow.range)continue;
          const conc=a.status.concealed; if(conc&&(conc.until==null||conc.until>=a.ownerTurns))continue;   // concealed: never seen entering
          if(!hasSight(s,watcher.x,watcher.y,a.x,a.y))continue;   // walls still hide the approach
          watcher.status.overwatch=null; watcher.tempoDebt=(watcher.tempoDebt||0)+ow.owed;
          log(s,{kind:"trigger",actor:watcher.id,target:a.id,text:`${watcher.name}'s Overwatch fires on ${a.name} (${ow.owed} AP owed next turn).`});
          strikeTarget(s,watcher,a,{name:"Overwatch snapshot",ability:"overwatch",concept:null,delivery:"line",damageType:"albedo",range:ow.range},ow.potency,["Overwatch: the watcher held their reaction for this shot."]);
        }
        if (ClassRuntime?.moved && !s.preview) ClassRuntime.moved(s, a, from, traversed, classH());   // Ranger: the route just walked is a readable trail
        if (a.character === "odysseus") a.walked = [...new Set([...(a.walked || []), ...traversed.map(([x,y]) => key(x,y))])];
        log(s, { kind: "move", actor: a.id, path: traversed, cost: spent, text: a.defeated ? `${a.name} got as far as (${a.x},${a.y}) before falling.` : `${a.name} moves ${spent} move point${spent === 1 ? "" : "s"} to (${a.x},${a.y}).` });
        if (!a.defeated) H.consumeDirective(s, a, [a.x, a.y], !!(dirOpen && !dirObeys));   // directives (machine P2): obeyed or defied, the move spends it
        if (!a.defeated) H.refundMove(s, a, route);   // movement money (machine P1): a completed walk pays refunds
        if (a.status.heldTones && a.walkedThisTurn > (C.concepts.solfeggio?.tones.moveBreak ?? 2)) {   // Solfeggio: moving breaks the hold
          a.status.heldTones = null;
          log(s, { kind: "effect", actor: a.id, text: `${a.name} moves too far and the held tones break.`, why: ["The verses are lost; Hold the Tone starts the bank again."] });
        }
        settleHomeward(s, a);
        if (!s.preview && !a.defeated) Orders()?.onMove(s, a, from, H);   // admiration: first to close with a formed enemy
      },
      jump(s, a, act) {
        { const hold = H.relocationHold(s, a); if (hold) return hold; }   // root, position lock, full entangled hold: same as Move
        if ((H.Injury?.gradeOf(a, "legs") || 0) === 2) return "Maimed legs can't jump: no voluntary movement.";
        if (a.soulless) return "The body lies soulless while its soul is out.";
        if (grappled(s, a)) return `${a.name} is held and cannot move.`;
        if (Vows) { const no = Vows.gate(s, a, "move", null, act, { log }); if (no) return no; }   // Vows: Rooted; breakVow elects the breach
        const ap = Math.round(jumpCost(s, a) * H.costMul(s, a));   // the charged price: a slimed unit pays x1.5, a held one x2 (loop#1a26cb88035)
        if (a.tempo < ap) return `Jump needs ${ap} action points (have ${a.tempo}).`;
        const [tx, ty] = act.to || [];
        if (isKraken(a) && tx != null && !H.bodyWet(s, a, tx, ty)) return "The kraken cannot leave the water.";
        if (!inside(s, tx, ty) || dist(s, a.x, a.y, tx, ty) !== 1) return "Jump to an adjacent tile.";
        const drop = heightAt(s, a.x, a.y) - heightAt(s, tx, ty);
        if (drop < 2) return "Jump is only needed for a drop of 2 or more levels.";
        if (tileAt(s, tx, ty).blocksMove || (barrierAt(s, tx, ty) && !barrierAt(s, tx, ty).passable) || unitAt(s, tx, ty)) return "The landing tile is blocked.";
        if (sized(a) && !footOpen(s, a, tx, ty, "move")) return "The landing has no room for the whole body.";   // TS-01: a big body must fit its footprint where it lands
        const from = [a.x, a.y], fromHeight = heightAt(s, a.x, a.y), spend = spendTempo(s, a, jumpCost(s, a), "Jump"); if (spend) return spend;
        if (H.hasTrait(a, "vestibularAcuity") && !a.vestibularAcuityUsed) a.vestibularAcuityUsed = true;
        a.x = tx; a.y = ty; a.moved = true; a.movedRound = s.round; delete a.status.sampleTray; if (!s.preview) ClassRuntime?.mise?.moved(s, a, classH());
        applyFall(s, a, a, fromHeight, heightAt(s, tx, ty), true, "jumping"); applyEntryEffects(s, a, a, tx, ty, "enters", from);
        if (!a.defeated) provokeOpportunity(s, a, from, [tx, ty]);
        H.HeldFire?.crossed(s, a, from, from); H.HeldFire?.entered(s, a, from);
        if (!a.defeated && ClassRuntime?.arctic) ClassRuntime.arctic.lineEnd(s, a, classH());   // AG1 (T3b): a jump that lands inside the frost line is bitten too
        log(s, { kind: "jump", actor: a.id, path: [from, [tx, ty]], text: `${a.name} jumps down ${drop} levels to (${tx},${ty}).` });
      },
      climb(s, a, act) {
        { const hold = H.relocationHold(s, a); if (hold) return hold; }   // root, position lock, full entangled hold: same as Move
        if ((H.Injury?.gradeOf(a, "legs") || 0) === 2) return "Maimed legs can't climb: no voluntary movement.";
        if (a.soulless) return "The body lies soulless while its soul is out.";
        if (grappled(s, a)) return `${a.name} is held and cannot move.`;
        if (Vows) { const no = Vows.gate(s, a, "move", null, act, { log }); if (no) return no; }   // Vows: Rooted; breakVow elects the breach
        const [tx, ty] = act.to || [];
        if (isKraken(a) && tx != null && !H.bodyWet(s, a, tx, ty)) return "The kraken cannot leave the water.";
        if (!climbOptions(s, a.id).some(o => o.to[0] === tx && o.to[1] === ty)) return "Choose an adjacent ledge you can climb.";   // TS-01: climbOptions already drops ledges the whole footprint cannot fit
        const climbCost = H.climbCost(s, a);
        const spendError = spendTempo(s, a, climbCost, "Climb"); if (spendError) return spendError;
        const from = [a.x, a.y], rise = heightAt(s, tx, ty) - heightAt(s, a.x, a.y); a.x = tx; a.y = ty; a.moved = true; a.movedRound = s.round; delete a.status.sampleTray; if (!s.preview) ClassRuntime?.mise?.moved(s, a, classH());
        log(s, { kind: "climb", actor: a.id, path: [from, [tx, ty]], text: `${a.name} climbs ${rise} levels to (${tx},${ty}); the climb uses the main action.` });
        applyEntryEffects(s, a, a, tx, ty, "enters", from);
        if (!a.defeated) provokeOpportunity(s, a, from, [tx, ty]);
        H.HeldFire?.crossed(s, a, from, from); H.HeldFire?.entered(s, a, from);
        if (!a.defeated && ClassRuntime?.arctic) ClassRuntime.arctic.lineEnd(s, a, classH());   // AG1: a climb that ends inside the frost line is bitten too
      },
      disengage(s, a) {   // provisional 15 AP: the rest of this turn, leaving a reach draws no opportunity attack
        if (a.disengageTurn === a.ownerTurns) return "Already disengaged this turn.";
        const cost = s.rules.opportunity?.disengageAp ?? 15;
        const spendError = spendTempo(s, a, cost, "Disengage"); if (spendError) return spendError;
        a.disengageTurn = a.ownerTurns;
        log(s, { kind: "act", actor: a.id, text: `${a.name} disengages (${cost} AP): leaving a reach this turn draws no swing.` });
      },
    };
    for (const type of Object.keys(family)) if (Object.prototype.hasOwnProperty.call(K.handlers, type)) throw new Error(`action type ${type} is installed twice (actions-movement.js)`);
    Object.assign(K.handlers, family);
    // Action seams cards (R-20261110-46): dive and surface (Sunken Ruins BD1).
    const diveCards = {
      dive: { type: "dive", drawer: "rituals", options(s, a, extra = {}) {
        const R = s.rules.dive; if (!R || !a || a.defeated || H.astralRegionOf?.(s, a.x, a.y) === "deep") return [];
        const ch = s.arena.map[a.y]?.[a.x]; if (ch !== "w" && ch !== "~") return [];
        const act = { type: "dive", actor: a.id };
        const pv = (extra.preview || ((st, ac) => H.preview(st, ac)))(s, act);
        const turns = H.deepBreathFor ? H.deepBreathFor(s, a) : (R.breathBase ?? 3);
        return [{ act, label: `Dive · ${R.ap} AP (${turns}t breath)`, cost: R.ap, off: !pv.ok, why: pv.ok ? "" : pv.error, help: `Drop into the underwater seabed (${turns} turns of breath before drowning).` }];
      } },
      surface: { type: "surface", drawer: "rituals", options(s, a, extra = {}) {
        if (!s.rules.dive || !a || a.defeated || H.astralRegionOf?.(s, a.x, a.y) !== "deep") return [];
        const act = { type: "surface", actor: a.id };
        const pv = (extra.preview || ((st, ac) => H.preview(st, ac)))(s, act);
        return [{ act, label: "Surface at rope · free", cost: 0, off: !pv.ok, why: pv.ok ? "" : pv.error, help: "Climb the rope back to the surface. If you opened the map, everyone below comes up alive." }];
      } },
      readSite: { type: "readSite", drawer: "rituals", options(s, a, extra = {}) {
        const rows = (H.ruinsReadRows || (() => []))(s, a);
        const out = [];
        for (const r of rows) for (const c of r.choices) {
          const act = { type: "readSite", actor: a.id, site: r.siteId, choice: c.index };
          const pv = (extra.preview || ((st, ac) => H.preview(st, ac)))(s, act);
          out.push({ act, label: `Read ${r.name} — ${c.text} · ${r.ap} AP`, cost: r.ap, off: !pv.ok, why: pv.ok ? `${r.question} The discovery pays at battle end, win or lose.` : pv.error, help: `${r.question} A right answer pays a discovery at battle end; a wrong answer gives a clue and can be retried.` });
        }
        return out;
      } },
      takeFind: { type: "takeFind", drawer: "rituals", options(s, a, extra = {}) {
        const rows = (H.ruinsTakeRows || (() => []))(s, a);
        const out = [];
        for (const r of rows) {
          const act = { type: "takeFind", actor: a.id, site: r.siteId };
          const pv = (extra.preview || ((st, ac) => H.preview(st, ac)))(s, act);
          out.push({ act, label: `Take ${r.findText} · ${r.ap} AP`, cost: r.ap, off: !pv.ok, why: pv.ok ? `Carry ${r.findText} from ${r.name}. It joins the rewards on a win; on a loss it stays on the seabed.` : pv.error, help: `Carry the find. It joins the battle's rewards on a win.` });
        }
        return out;
      } },
    };
    H.actionCards ||= {};
    for (const type of Object.keys(diveCards)) if (Object.prototype.hasOwnProperty.call(H.actionCards, type)) throw new Error(`action card ${type} is installed twice (actions-movement.js)`);
    Object.assign(H.actionCards, diveCards);
  })();
});
