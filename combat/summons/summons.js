"use strict";
// Summon rules: who can be called (from memory-palace progress), where they appear, the actor record
// the engine adds, expiry, and each attitude's target policy. Pure functions; the engine owns turns.
//
//   available(palace)                     palace = { rooms: { [roomId]: { visited, recalled } } }
//   canSummon(battle, id)                 battle = { active: [ids], used: [ids], ap, pf }
//   placeSummon(arena, from, occupied)    nearest free walkable tile within rules.appearsWithin
//   makeSummonActor(id, { owner, at, bond })
//   afterOwnTurn(actor)                   → { actor, expired }
//   pickTarget(snapshot, actor)           → { target, why, stand }   (attitude policy)
//
// Bond with the palace: visiting a summon's room unlocks it (bond 1); recalling it correctly in
// Recall mode strengthens it (bond 2: +1 turn). Learning the palace is how you build your roster.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./summons-data.js"), require("../terrain/mapgen.js"), require("../classes/classes-data.js"), require("./tandem.js"), require("./tandem-trial.js"));
  else root.ConceptCombatSummons = factory(root.ConceptCombatSummonData, root.ConceptCombatMapgen, root.ConceptCombatClassData, root.ConceptCombatTandem, root.ConceptCombatTandemTrial);
})(typeof self !== "undefined" ? self : this, function (SD, G, CD, Tandem, Trial) {
  const R = SD.rules, DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const man = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  // A body's tiles, anchor top-left (engine.js footprint). Technique and ultimate reach is measured from the nearest tile of a
  // big summon's body (MX2: the two-tile Max Khan); a one-tile summon measures exactly as `man`.
  const body = (u) => { const w = u.size?.w || 1, h = u.size?.h || 1, out = []; for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) out.push({ x: u.x + dx, y: u.y + dy }); return out; };
  const reach = (u, me) => Math.min(...body(me).map((p) => man(u, p)));
  function roll(seed, tag) {
    let h = 2166136261;
    for (const c of `${seed}:${tag}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }

  // Two unlock sources:
  //   battle game: { unlocked: [ids] } from the persistent account (account/account.js, by level)
  //   palace:      { rooms: { [roomId]: { visited, recalled } } }  (kept for the exploratory game)
  // In the battle game the summon's strength comes from the in-combat question (questions.js), not the palace.
  function available(source = { rooms: {} }) {
    if (Array.isArray(source.unlocked)) return Object.entries(SD.summons).map(([id, s]) => ({
      id, name: s.name, attitude: s.attitude, room: s.room, unlocked: source.unlocked.includes(id), bond: 1, duration: R.baseDuration, by: "account" }));
    const palace = source;
    return Object.entries(SD.summons).map(([id, s]) => {
      const room = (palace.rooms || {})[s.room] || {};
      const bond = s.tenantOnly ? 0 : room.recalled ? 2 : room.visited ? 1 : 0;
      return { id, name: s.name, attitude: s.attitude, room: s.room, bond, unlocked: bond > 0, duration: R.baseDuration + (bond === 2 ? R.bondBonusDuration : 0) };
    });
  }

  function canSummon(battle, id, palace) {
    const a = available(palace).find((x) => x.id === id);
    if (!a) return { ok: false, reason: "No such summon." };
    if (!a.unlocked) return { ok: false, reason: a.by === "account" ? `${a.name} isn't in your palace yet: level up to unlock them.` : `Visit ${a.name}'s room in the memory palace first.` };
    const maxActive = battle.maxActive ?? R.maxActive, apCost = battle.apCost ?? R.actionCost, phiCost = battle.phiCost ?? R.phiCost;
    if ((battle.active || []).length >= maxActive) return { ok: false, reason: maxActive === 1 ? "Another summon is already on the field." : `Your ${maxActive} summon slots are already occupied.` };
    if (R.oncePerEncounter && (battle.used || []).includes(id)) return { ok: false, reason: (battle.pricedCalls || []).includes(id) ? `${a.name} cannot be called this battle: a failed Trial took its call.` : `${a.name} has already returned to the palace this battle.` };   // Tandem T5a: a call price (summons/tandem-trial.js takeCall)
    if ((battle.ap ?? 100) < apCost) return { ok: false, reason: `Summoning needs ${apCost} action points.` };
    if ((battle.pf ?? 30) < phiCost) return { ok: false, reason: `Summoning needs ${phiCost} ΦF.` };
    return { ok: true, duration: a.duration, bond: a.bond };
  }

  function placementTiles(arena, from, occupied = new Set()) {
    const costs = G.walkCosts(arena, from);
    const out = [];
    for (const [k, c] of costs) {
      if (k === `${from[0]},${from[1]}` || occupied.has(k)) continue;
      const [x, y] = k.split(",").map(Number);
      const d = Math.abs(x - from[0]) + Math.abs(y - from[1]);
      if (d > R.appearsWithin) continue;
      out.push({ at: [x, y], distance: d, cost: c, key: k });
    }
    return out.sort((a, b) => a.distance - b.distance || a.cost - b.cost || a.key.localeCompare(b.key)).map(x => x.at);
  }
  function placeSummon(arena, from, occupied = new Set(), preferredAt = null) {
    const options = placementTiles(arena, from, occupied);
    if (preferredAt) return options.some(at => at[0] === preferredAt[0] && at[1] === preferredAt[1]) ? preferredAt.slice() : null;
    return options[0] || null;
  }

  // A summon with several `looks` (the Raven walks or flies, R-20261103-10) wears one of them for its stay. Pictures only. The pick is a
  // hash of the battle's seed, the round and the caller (spawn: { seed, round }), so it replays and spends no roll. No spawn: the usual look.
  function lookFor(id, spawn, owner) {
    const looks = SD.summons[id]?.looks;
    return looks?.length && spawn ? looks[Math.floor(roll(spawn.seed ?? 0, `look:${id}:${spawn.round ?? 0}:${owner}`) * looks.length)] : null;
  }

  // bond 2 / potencyMul come from the summon question (questions.scoreAnswer) or the palace recall.
  function makeSummonActor(id, { owner = "player", at, bond = 1, potencyMul = 1, durationAdd = 0, program = null, form = null, coherence = null, spawn = null } = {}) {
    const s = SD.summons[id], look = lookFor(id, spawn, owner);
    const stage = s.tenantOnly && coherence != null ? SD.azizaStage(coherence) : null;
    const untimed = stage?.duration === null;
    const turnsLeft = untimed ? null : Math.max(1, (stage?.duration ?? R.baseDuration) + (bond === 2 ? R.bondBonusDuration : 0) + durationAdd);
    const maxLF = stage?.maxLF ?? R.maxLF;
    const tandemBlock = s.tandem ? JSON.parse(JSON.stringify(s.tandem)) : null;
    if (tandemBlock && Array.isArray(tandemBlock.programs) && tandemBlock.programs.length) {
      tandemBlock.activeProgram = program && tandemBlock.programs.some((p) => p.id === program) ? program : tandemBlock.programs[0].id;
    }
    let shape = { name: s.name, winged: false };
    if (tandemBlock && Array.isArray(tandemBlock.forms) && tandemBlock.forms.length)   // Tandem T4: a molting tandem arrives in the form it has reached (the battle's tandemForms, from the account; else Form 1)
      shape = Tandem.applyForm(tandemBlock, Math.min(tandemBlock.forms.length, 3, Math.max(1, Math.floor(form) || 1)));
    return {
      id: `summon-${id}`, name: shape.name, ...(shape.winged ? { winged: true } : {}), side: "player", controller: "ai", character: id, ...(shape.sprite || look || s.sprite ? { sprite: shape.sprite || look || s.sprite } : {}),   // a summon drawn from another body's art (Gaia); a molting tandem's form sheet (T5a)
      summon: { key: id, owner, turnsLeft, bond, potencyMul: potencyMul * (stage?.potency ?? 1), ...(stage ? { coherence, untimed } : {}), ...(tandemBlock ? { tandem: tandemBlock } : {}) },
      attitude: s.attitude, weights: SD.attitudes[s.attitude].weights,
      primary: s.standIn.primary, secondary: s.standIn.secondary,
      maxLF, lf: maxLF, x: at[0], y: at[1],
    };
  }

  // Death's door: does a summon arrive when its owner goes down? Pure and seeded.
  //   deathDoor({ seed, round, ownerId, apLeft, unlocked: [ids], used: [ids], active: [ids], spent, gambler })
  //     → { ok, id, chance, roll, reason }
  //   deathDoorNeed(gambler)           → action points that must be unspent: the summon's cost, half for a Gambler
  //   deathDoorChance(apLeft, gambler) → the odds alone (0 below the requirement), for menus and the AI
  function deathDoorNeed(gambler = false) {
    const D = R.deathDoor; if (!D || !D.requiresSummonCost) return 1;
    return Math.ceil(R.actionCost * (gambler && D.gambler ? D.gambler.costMul : 1));
  }
  function deathDoorChance(apLeft = 0, gambler = false) {
    const D = R.deathDoor; if (!D || !(apLeft >= deathDoorNeed(gambler))) return 0;
    const mul = gambler && D.gambler ? D.gambler.chanceMul : 1;
    return Math.min(D.maxChance * mul, (D.baseChance + D.perTurnOfAp * Math.min(1, apLeft / 100)) * mul);
  }
  function deathDoor({ seed = 0, round = 0, ownerId = "player", apLeft = 0, unlocked = [], used = [], active = [], spent = false, gambler = false } = {}) {
    const D = R.deathDoor, no = (reason, extra = {}) => ({ ok: false, id: null, chance: 0, roll: null, reason, ...extra });
    if (!D) return no("death's door is off");
    if (spent && D.oncePerBattle) return no("already used this battle");
    if (!(apLeft > 0)) return no("no action points left");
    if (active.length >= R.maxActive) return no("a summon is already on the field");
    const pool = unlocked.filter((id) => SD.summons[id] && !SD.summons[id].tenantOnly && !(R.oncePerEncounter && used.includes(id))).sort();
    if (!pool.length) return no("no unlocked summon left to come");
    if (apLeft < deathDoorNeed(gambler)) return no(`fewer than the ${deathDoorNeed(gambler)} action points a summon costs${gambler ? " a Gambler" : ""}`);
    const chance = deathDoorChance(apLeft, gambler);
    const r = roll(seed, `deathDoor:${round}:${ownerId}`);
    if (r >= chance) return no("the roll failed", { chance, roll: r });
    return { ok: true, id: pool[Math.floor(roll(seed, `deathDoor:who:${round}:${ownerId}`) * pool.length)], chance, roll: r, reason: null };
  }

  // The form currently driving a summon: its MAX form once revealed, else its true form, else null.
  // Techniques, ultimates and summaries all read through here so MAX replaces cleanly.
  function activeForm(summon) {
    const def = SD.summons[summon?.summon?.key];
    if (summon?.summon?.maxForm && def?.maxForm) return def.maxForm;
    if (summon?.summon?.trueForm && def?.trueForm) return def.trueForm;
    return null;
  }
  function activeUltimate(summon) {
    const def = SD.summons[summon?.summon?.key];
    if (summon?.summon?.maxForm && def?.maxForm?.ultimate) return def.maxForm.ultimate;
    return def?.ultimate;
  }

  // Reveal once per summoned incarnation; closing the dream does not undo it.
  function revealTrueForm(actor) {
    const form=SD.summons[actor.summon?.key]?.trueForm;
    if(!form || actor.summon.trueForm || actor.defeated || actor.lf<=0) return {actor,changed:false};
    const maxLF=Math.round(actor.maxLF*form.maxLFMul);
    // True-form passives merge onto what the summon already has; channel resistances multiply.
    const extra=form.passives || {},channels={...(actor.passives?.channelDamageMul || {})};
    for(const [type,mul] of Object.entries(extra.channelDamageMul || {})) channels[type]=+((channels[type] ?? 1)*mul).toFixed(4);
    const passives={...(actor.passives || {}),...extra,pfRegenAdd:(actor.passives?.pfRegenAdd || 0)+form.pfRegenAdd};
    if(Object.keys(channels).length) passives.channelDamageMul=channels;
    const summon={...actor.summon,trueForm:true,trueFormPotencyMul:form.potencyMul};
    if(form.technique) summon.technique={id:form.technique.id,cooldown:0,uses:0};   // unlocked by the reveal; ready on its next turn
    const out={...actor,name:form.name,sprite:SD.summons[actor.summon.key].looks?.includes(actor.sprite) ? actor.sprite : form.sprite || actor.sprite,maxLF,
      lf:Math.max(1,Math.round(maxLF*actor.lf/actor.maxLF)),passives,summon};
    if(form.traits) out.trueFormTraits=form.traits.map(t=>t.id);
    return {changed:true,actor:out,text:form.text};
  }

  // MAX reveal (Mala, 2026-10-24): a revealed summon with a maxForm goes MAX permanently for this stay.
  // Double the turns left, the MAX body's LF and potency, the MAX technique ready on its next turn, and
  // a fresh ultimate (the new form has its own to give). Nothing here fades when the dream closes.
  //
  // A MAX form with a `size` (MX2: the Khan's winged rhino, {w:2,h:1}) rises into a bigger body. The engine finds the room
  // first (maxRoom) and passes the anchor; the body never squeezes or overlaps, and with no room the channel is refused.
  function revealMaxForm(actor, at = null) {
    const form=SD.summons[actor.summon?.key]?.maxForm;
    if(!form || !actor.summon?.trueForm || actor.summon.maxForm || actor.defeated || actor.lf<=0) return {actor,changed:false};
    const maxLF=Math.round(actor.maxLF*form.maxLFMul);
    const extra=form.passives || {},channels={...(actor.passives?.channelDamageMul || {})};
    for(const [type,mul] of Object.entries(extra.channelDamageMul || {})) channels[type]=+((channels[type] ?? 1)*mul).toFixed(4);
    const passives={...(actor.passives || {}),...extra,pfRegenAdd:(actor.passives?.pfRegenAdd || 0)+(form.pfRegenAdd || 0)};
    if(Object.keys(channels).length) passives.channelDamageMul=channels;
    const summon={...actor.summon,maxForm:true,maxFormPotencyMul:form.potencyMul,
      turnsLeft:Math.max(1,(actor.summon.turnsLeft ?? 1)*(form.turnsMul ?? 2)),ultimateUsed:false};
    if(form.technique) summon.technique={id:form.technique.id,cooldown:0,uses:0};
    const out={...actor,name:form.name,sprite:form.sprite || actor.sprite,maxLF,
      lf:Math.max(1,Math.round(maxLF*actor.lf/actor.maxLF)),passives,summon};
    if(form.traits) out.trueFormTraits=form.traits.map(t=>t.id);
    if(form.size){ out.size={...form.size}; if(at){ out.x=at[0]; out.y=at[1]; } }
    if(form.flies) out.winged=true;   // the flight carrier (class-runtime isFlyer): the same Flight rule every flyer uses
    return {changed:true,actor:out,text:form.text};
  }
  // Where a sized MAX form's body goes: the anchor of a footprint that covers the summon's own tile, trying the summon's
  // tile as the anchor first (the body grows east), then one west. `open(x,y)` says whether a tile can take the new body
  // (inside, walkable, no closed barrier, no other unit). Null = no room: the engine refuses before anything is spent.
  function maxRoom(actor, open) {
    const form=SD.summons[actor.summon?.key]?.maxForm, w=form?.size?.w || 1, h=form?.size?.h || 1;
    if(w===1 && h===1) return [actor.x,actor.y];
    for(let ax=actor.x; ax>actor.x-w; ax--) {
      let fits=true;
      for(let dy=0; dy<h && fits; dy++) for(let dx=0; dx<w && fits; dx++) { const x=ax+dx, y=actor.y+dy; if(!(x===actor.x && y===actor.y) && !open(x,y)) fits=false; }
      if(fits) return [ax,actor.y];
    }
    return null;
  }

  // ── true-form techniques ──────────────────────────────────────────────────────────────────
  // Unlocked by the reveal. At the start of each of its own turns a revealed summon uses its
  // technique if the cooldown is up and it has a legal use; otherwise nothing is spent. Pure:
  //   trueFormTechnique(snapshot, summon) → { fired, summon, effects, event }
  //   snapshot = pickTarget's snapshot + { isFree(x,y), fields: [{kind,x,y}], hiddenCards: { unitId: n } }
  // Effects are applied by the engine (applyTrueFormEffects):
  //   damage {target,potency,channel}   stun {target,points}   root {target,turns}
  //   revealCard {target}               trash {tiles,hazard,rounds}   mushroom {at,heal,rounds}
  //   ward {target,protection,turns}    (a petal ward: never on the summon itself, never over another kind of ward)
  const isDog = (u) => u?.companion?.key === "kaipo";   // Kaipo is nobody's pick (R-20261217-41); a battery that covers him still reaches him
  function trueFormTechnique(snap, me) {
    const form=activeForm(me), T=form?.technique, state=me.summon?.technique;
    const idle=(summon=me)=>({fired:false,summon,effects:[],event:null});
    if(!T || !state || !me.summon.trueForm || me.defeated || (me.lf ?? 1)<=0) return idle();
    if(state.cooldown>0) return idle({...me,summon:{...me.summon,technique:{...state,cooldown:state.cooldown-1}}});
    const live=(u)=>u && !u.defeated && (u.lf ?? 1)>0 && !u.notArrived;
    const hostiles=snap.units.filter(u=>live(u) && u.side!==me.side && !u.wild && u.category!=="bystander" && u.side!=="bystander"), inRange=hostiles.filter(u=>reach(u,me)<=T.range && !isDog(u) && !snap.unseen?.includes(u.id));   // bystanders are never technique targets (Mala: summons tacked the Tourist)
    const allies=snap.units.filter(u=>live(u) && u.side===me.side);
    const preferred=()=>{ const pick=pickTarget({...snap,units:snap.units.filter(u=>!u.wild)},me).target; return inRange.find(u=>u.id===pick) || [...inRange].sort((a,b)=>reach(a,me)-reach(b,me) || (a.id<b.id?-1:1))[0] || null; };
    const free=(x,y)=>x>=0 && y>=0 && x<(snap.width ?? 99) && y<(snap.height ?? 99) && (!snap.isFree || snap.isFree(x,y));
    const mul=(me.summon.potencyMul || 1)*(me.summon.trueFormPotencyMul || 1)*(me.summon.maxFormPotencyMul || 1), k=(n)=>Math.round(n*mul);
    let effects=[], text="", tiles=null;
    if(T.kind==="trash") {
      const t=preferred(); if(!t) return idle();
      tiles=[[t.x,t.y],...DIRS.map(([dx,dy])=>[t.x+dx,t.y+dy]).filter(([x,y])=>T.spread>0 && free(x,y))];
      effects=[{kind:"damage",target:t.id,potency:k(T.potency),channel:T.channel},{kind:"trash",tiles,hazard:T.hazard,rounds:T.rounds}];
      text=`${me.name} hurls trash at ${t.name || t.id}; ${tiles.length} tile${tiles.length===1?"":"s"} become Trash for ${T.rounds} rounds.`;
    } else if(T.kind==="imaginaryStrike") {
      const t=preferred(); if(!t) return idle();
      const friends=Math.min(T.maxFriends,allies.filter(u=>u.dream?.imaginaryFriend).length);
      effects=[{kind:"damage",target:t.id,potency:k(T.potency+T.perFriend*friends),channel:T.channel}]; tiles=[[t.x,t.y]];
      text=`${me.name} tags ${t.name || t.id}${friends?`, and ${friends} imaginary friend${friends===1?" joins":"s join"} in`:""}.`;
    } else if(T.kind==="decree") {
      const t=[...inRange].sort((a,b)=>b.lf-a.lf || reach(a,me)-reach(b,me) || (a.id<b.id?-1:1))[0]; if(!t) return idle();
      effects=[{kind:"root",target:t.id,turns:T.rootTurns},{kind:"stun",target:t.id,points:T.stunPoints}]; tiles=[[t.x,t.y]];
      text=`${me.name} orders ${t.name || t.id} to kneel.`;
    } else if(T.kind==="deed") {
      // Goethe (Muse Berry BD, 2026-10-29): one committed act — damage plus a root where they stand.
      const t=preferred(); if(!t) return idle();
      effects=[{kind:"damage",target:t.id,potency:k(T.potency),channel:T.channel},{kind:"root",target:t.id,turns:T.rootTurns}]; tiles=[[t.x,t.y]];
      text=`${me.name} acts, and ${t.name || t.id} is held by the consequence.`;
    } else if(T.kind==="battery") {
      // Aim at the enemy tile that catches the most hostiles; ties go to the nearer, then the lower id.
      const aim=[...inRange].map(c=>({c,n:hostiles.filter(u=>man(u,c)<=T.radius && !isDog(u)).length}))
        .sort((a,b)=>b.n-a.n || man(a.c,me)-man(b.c,me) || (a.c.id<b.c.id?-1:1))[0]; if(!aim) return idle();
      const caught=hostiles.filter(u=>man(u,aim.c)<=T.radius);
      effects=caught.map(u=>({kind:"damage",target:u.id,potency:k(T.potency),channel:T.channel}));
      tiles=[]; for(let y=aim.c.y-T.radius;y<=aim.c.y+T.radius;y++) for(let x=aim.c.x-T.radius;x<=aim.c.x+T.radius;x++) if(Math.abs(x-aim.c.x)+Math.abs(y-aim.c.y)<=T.radius && x>=0 && y>=0 && x<(snap.width ?? 99) && y<(snap.height ?? 99)) tiles.push([x,y]);
      text=`${me.name}'s ${T.name} fires on ${aim.c.name || aim.c.id}: ${caught.length} enem${caught.length===1?"y":"ies"} caught.`;
    } else if(T.kind==="isolate") {
      // Genghis Khan: the enemy with the fewest of its own side near it; ties go to the nearer, then the lower id.
      const near=(u)=>hostiles.filter(o=>o.id!==u.id && o.side===u.side && man(o,u)<=T.radius).length;
      const t=[...inRange].sort((a,b)=>near(a)-near(b) || reach(a,me)-reach(b,me) || (a.id<b.id?-1:1))[0]; if(!t) return idle();
      const alone=near(t)===0;
      effects=[{kind:"damage",target:t.id,potency:k(T.potency+(alone?T.aloneBonus:0)),channel:T.channel}]; tiles=[[t.x,t.y]];
      if(T.knock) effects.push({kind:"knock",target:t.id,tiles:T.knock});   // MAX Khan's Charge: the rider's weight carries through
      text=`${me.name} ${T.knock?"charges":"rides down"} ${t.name || t.id}${alone?", who stands alone":""}.`;   // the knock logs its own push or resist
    } else if(T.kind==="streak") {
      // Kobe: the same shot on the same opponent. The count is kept on the technique state.
      const held=inRange.find(u=>u.id===state.streakTarget), t=held || preferred(); if(!t) return idle();
      const streak=held ? Math.min(T.maxStreak,(state.streak || 0)+1) : 0;
      effects=[{kind:"damage",target:t.id,potency:k(T.potency+T.perStreak*streak),channel:T.channel}]; tiles=[[t.x,t.y]];
      text=`${me.name} shoots over ${t.name || t.id}${streak?` again (${streak+1} in a row)`:""}.`;
      return {fired:true,effects,
        summon:{...me,summon:{...me.summon,technique:{...state,cooldown:T.cooldown-1,uses:state.uses+1,streakTarget:t.id,streak}}},
        event:{kind:"trueFormTechnique",actor:me.id,technique:T.id,tiles,text:`${T.name}: ${text}`,why:[T.text]}};
    } else if(T.kind==="dread") {
      // The least steady enemy in range: lowest ego, then the nearer, then the lower id.
      const t=[...inRange].sort((a,b)=>(a.ego ?? 0.5)-(b.ego ?? 0.5) || reach(a,me)-reach(b,me) || (a.id<b.id?-1:1))[0]; if(!t) return idle();
      effects=[{kind:"dread",target:t.id,points:T.stunPoints,egoLoss:T.egoLoss}]; tiles=[[t.x,t.y]];
      text=`${me.name} turns every eye on ${t.name || t.id}.`;
    } else if(T.kind==="syllogism") {
      // Prefer a target that still has something hidden; otherwise the refutation alone.
      const hidden=(u)=>snap.hiddenCards?.[u.id] || 0;
      const t=[...inRange].sort((a,b)=>(hidden(b)>0)-(hidden(a)>0) || (snap.effectsBy?.[b.id] || 0)-(snap.effectsBy?.[a.id] || 0) || reach(a,me)-reach(b,me) || (a.id<b.id?-1:1))[0]; if(!t) return idle();
      effects=[{kind:"revealCard",target:t.id},{kind:"stun",target:t.id,points:T.stunPoints}]; tiles=[[t.x,t.y]];
      text=`${me.name} reasons from first principles about ${t.name || t.id}.`;
    } else if(T.kind==="petalWard") {
      // Mitsuko MAX: the ward follows need. Lowest LF share first; never herself; it replaces only a weaker petal or flow-state ward.
      const p=k(T.protection), share=(u)=>(u.lf ?? 1)/(u.maxLF || 1);
      const t=allies.filter(u=>u.id!==me.id && reach(u,me)<=T.range && (!u.status?.ward || ((u.status.ward.petal || u.status.ward.flow) && u.status.ward.protection<p)))
        .sort((a,b)=>share(a)-share(b) || reach(a,me)-reach(b,me) || (a.id<b.id?-1:1))[0]; if(!t) return idle();
      effects=[{kind:"ward",target:t.id,protection:p,turns:T.turns}]; tiles=[[t.x,t.y]];
      text=`${me.name} lays a ${p}-point petal ward on ${t.name || t.id}.`;
    } else if(T.kind==="sporefall") {
      const planted=(snap.fields || []).filter(f=>f.kind==="mushroom");
      if(planted.length>=T.maxOnField) return idle();
      const open=(u)=>DIRS.map(([dx,dy])=>[u.x+dx,u.y+dy]).filter(([x,y])=>free(x,y) && !planted.some(f=>f.x===x && f.y===y))
        .sort((a,b)=>a[1]-b[1] || a[0]-b[0])[0];
      // Most-hurt ally in range first (by missing share of LF); Zherm himself is always a candidate.
      const order=allies.filter(u=>reach(u,me)<=T.range).sort((a,b)=>a.lf/a.maxLF-b.lf/b.maxLF || reach(a,me)-reach(b,me) || (a.id<b.id?-1:1));
      let at=null, beside=null; for(const u of order){ at=open(u); if(at){ beside=u; break; } }
      if(!at) return idle();
      effects=[{kind:"mushroom",at,heal:T.heal,rounds:T.rounds}]; tiles=[at];
      text=`${me.name} drops a mushroom at (${at.join(",")}) beside ${beside.id===me.id?"himself":(beside.name || beside.id)}.`;
    } else return idle();
    return {fired:true,effects,
      summon:{...me,summon:{...me.summon,technique:{...state,cooldown:T.cooldown-1,uses:state.uses+1}}},
      event:{kind:"trueFormTechnique",actor:me.id,technique:T.id,tiles,text:`${T.name}: ${text}`,why:[T.text]}};
  }

  // Imaginary Friend: who currently holds the trait, if anyone (first by id for determinism).
  function imaginaryFriendHost(units) {
    return units.filter(u=>u.summon?.trueForm && !u.defeated && (u.lf ?? 1)>0 && SD.summons[u.summon.key]?.trueForm?.imaginaryFriend)
      .sort((a,b)=>a.id<b.id?-1:1)[0] || null;
  }

  function afterOwnTurn(actor) {
    if (actor.summon.untimed) return { actor, expired: false };
    const turnsLeft = actor.summon.turnsLeft - 1;
    return { actor: { ...actor, summon: { ...actor.summon, turnsLeft } }, expired: turnsLeft <= 0 };
  }

  // snapshot = { seed, round, units: [{ id, side, x, y, lf, maxLF, defeated, summon? }],
  //              lastAttackerOf: { unitId: attackerId }, playerTarget, focus, effectsBy: { unitId: n } }
  function pickTarget(snap, me) {
    const live = (u) => u && !u.defeated && (u.lf ?? 1) > 0;
    const anyHostile = snap.units.filter((u) => live(u) && u.side !== me.side && u.category !== "bystander" && u.side !== "bystander" && !isDog(u));   // bystanders are never attitude targets (Mala: summons tacked the Tourist)
    if (!anyHostile.length) return { target: null, why: "no one to fight", stand: null };
    const allies = snap.units.filter((u) => live(u) && u.side === me.side && u.id !== me.id);
    const owner = snap.units.find((u) => u.id === me.summon.owner);
    // Enemies come first; a monster is only targeted when it threatens the summon or its owner up close.
    const threat = anyHostile.filter((u) => u.side === "wild" && [me, owner].some((v) => v && man(u, v) <= 1))
      .sort((a, b) => man(a, me) - man(b, me) || (a.id < b.id ? -1 : 1))[0];
    if (threat) return { target: threat.id, why: "self-defence against a monster", stand: null };
    const enemies = anyHostile.filter((u) => u.side === "enemy");
    const hostile = enemies.length ? enemies : anyHostile;
    const nearest = (from, list = hostile) => [...list].sort((a, b) => man(a, from) - man(b, from) || (a.id < b.id ? -1 : 1))[0];
    const byId = (id) => hostile.find((u) => u.id === id);
    const att = SD.attitudes[me.attitude];
    let target = null, why = att.target, stand = null;
    switch (att.target) {
      case "strongestThreat": target = [...hostile].sort((a, b) => b.lf - a.lf || man(a, me) - man(b, me))[0]; break;
      case "attackerOfWeakestAlly": {
        const weak = [...allies].sort((a, b) => a.lf / a.maxLF - b.lf / b.maxLF || (a.id < b.id ? -1 : 1))[0];
        if (weak) { target = byId(snap.lastAttackerOf?.[weak.id]) || nearest(weak); stand = [weak.x, weak.y]; why = `protecting ${weak.id}`; }
        break;
      }
      case "seededRandom": target = hostile[Math.floor(roll(snap.seed, `${snap.round}:${me.id}`) * hostile.length)]; break;
      case "lastAttacker": target = byId(snap.lastAttackerOf?.[me.summon.owner]); if (owner) stand = [owner.x, owner.y]; break;
      case "focusFire": target = byId(snap.playerTarget); break;
      case "sameTargetUntilDown": target = byId(snap.focus); break;
      case "loadBearing": target = [...hostile].sort((a, b) => (snap.effectsBy?.[b.id] || 0) - (snap.effectsBy?.[a.id] || 0) || man(a, me) - man(b, me))[0];
        if (!(snap.effectsBy?.[target.id] > 0)) target = null; break;
      case "isolated": target = [...hostile].sort((a, b) => iso(b) - iso(a) || man(a, me) - man(b, me))[0]; break;
      case "clustered": target = [...hostile].sort((a, b) => crowd(b) - crowd(a) || man(a, me) - man(b, me))[0]; break;
      case "unaware": { const attackers = new Set(Object.values(snap.lastAttackerOf || {})); target = [...hostile].filter((u) => !attackers.has(u.id)).sort((a, b) => man(a, me) - man(b, me))[0]; break; }
    }
    function iso(u) { const others = hostile.filter((v) => v !== u); return others.length ? Math.min(...others.map((v) => man(u, v))) : 99; }
    function crowd(u) { return hostile.filter((v) => v !== u && man(u, v) <= 2).length; }
    if (!target) { target = nearest(me); why = `${att.target} found no fit; nearest instead`; }
    return { target: target.id, why, stand };
  }

  // ── ordering the summon's ultimate (player's full charge → summon fires next turn) ─────────
  //   canOrderUltimate(player, summon, rules)      rules = engine rules (ultimateChargeMax)
  //   orderUltimate(player, summon, snapshot)      → { player, summon, order, event }
  //   resolveUltimate(snapshot, summon)            → { effects, tiles, event }   (engine applies effects)
  function canOrderUltimate(player, summon, rules = { ultimateChargeMax: 100 }) {
    const O = R.order;
    if (!summon || !summon.summon || summon.defeated) return { ok: false, reason: "No summon on the field." };
    if (summon.summon.ultimateUsed && O.oncePerAppearance) return { ok: false, reason: `${summon.name} has already used its ultimate.` };
    if (summon.summon.order) return { ok: false, reason: `${summon.name} already has its orders.` };
    if ((player.ultimateCharge ?? 0) < rules.ultimateChargeMax) return { ok: false, reason: "Your ultimate charge must be full to give that order." };
    if ((player.tempo ?? 100) < O.actionCost) return { ok: false, reason: `Giving the order needs ${O.actionCost} action points.` };
    return { ok: true };
  }

  function areaAround([cx, cy], radius, snap) {
    if (radius === "all") return null;                                  // whole board
    const tiles = [];
    const w = snap.width ?? 99, h = snap.height ?? 99;
    for (let y = cy - radius; y <= cy + radius; y++) for (let x = cx - radius; x <= cx + radius; x++)
      if (x >= 0 && y >= 0 && x < w && y < h && Math.abs(x - cx) + Math.abs(y - cy) <= radius) tiles.push([x, y]);
    return tiles;
  }
  // A line ultimate (MX2: You Defended the Wrong Horizon): `length` tiles straight out from the body toward the aim, along
  // whichever axis is farther (ties go east-west); no aim, or the aim on the body, runs east. Clipped to the board.
  function lineFrom(summon, [cx, cy], length, snap) {
    const tiles = body(summon), w = snap.width ?? 99, h = snap.height ?? 99;
    const from = [...tiles].sort((a, b) => man({ x: cx, y: cy }, a) - man({ x: cx, y: cy }, b))[0];
    const dx = cx - from.x, dy = cy - from.y;
    const [sx, sy] = Math.abs(dx) >= Math.abs(dy) ? [dx < 0 ? -1 : 1, 0] : [0, dy < 0 ? -1 : 1];
    const mine = (x, y) => tiles.some((p) => p.x === x && p.y === y);
    let ox = from.x, oy = from.y; while (mine(ox + sx, oy + sy)) { ox += sx; oy += sy; }   // start at the body's edge on that side
    const out = [];
    for (let i = 1; i <= length; i++) { const x = ox + sx * i, y = oy + sy * i; if (x < 0 || y < 0 || x >= w || y >= h) break; out.push([x, y]); }
    return out;
  }
  function centreFor(play, snap, summon) {
    if (play.centre === "playerTarget") {
      if (Array.isArray(snap.playerTarget)) return snap.playerTarget.slice();
      const t = snap.units.find((u) => u.id === snap.playerTarget && !u.defeated);
      if (t) return [t.x, t.y];
    }
    return [summon.x, summon.y];
  }

  function orderUltimate(player, summon, snap, rules = {}) {
    rules = { ultimateChargeMax: 100, ...rules };
    const can = canOrderUltimate(player, summon, rules);
    if (!can.ok) return { ...can, player, summon };
    const play = activeUltimate(summon).play;
    const centre = play.type === "nova" ? centreFor(play, snap, summon) : null;
    const announced = play.type === "nova";
    const order = { type: play.type, centre, tiles: announced ? (play.shape === "line" ? lineFrom(summon, centre, play.length, snap) : areaAround(centre, play.radius, snap)) : null, announced,
      potencyMul: announced ? (rules.announceMultiplier ?? R.order.announceMultiplier) : 1,
      targetId: typeof snap.playerTarget === "string" ? snap.playerTarget : null, orderedRound: snap.round };
    return {
      ok: true,
      player: { ...player, ultimateCharge: 0, tempo: (player.tempo ?? 100) - R.order.actionCost },
      summon: { ...summon, summon: { ...summon.summon, order, holdPosition: R.order.holdPosition && play.type === "nova" } },
      order,
      event: { kind: "summonOrder", actor: summon.id, by: player.id, type: play.type, tiles: order.tiles,
        text: `${player.name || player.id} spends a full ultimate: ${summon.name} will use ${activeUltimate(summon).name} next turn.${order.announced ? " The area is announced." : ""}` },
    };
  }

  function resolveUltimate(snap, summon) {
    const def = SD.summons[summon.summon.key], ult = activeUltimate(summon), play = ult.play, order = summon.summon.order;
    if (!order) return { effects: [], tiles: null, event: null };
    const live = (u) => u && !u.defeated && (u.lf ?? 1) > 0;
    const allies = snap.units.filter((u) => live(u) && u.side === summon.side);
    const hostiles = snap.units.filter((u) => live(u) && u.side !== summon.side);
    const centre = order.centre || [summon.x, summon.y];
    const tiles = order.tiles || areaAround(centre, play.radius, snap);
    const inArea = (u) => !tiles || body(u).some((p) => tiles.some(([x, y]) => p.x === x && p.y === y));   // any tile of a big body (MX2)
    const effects = [], mul = (summon.summon.potencyMul || 1) * (summon.summon.trueFormPotencyMul || 1) * (summon.summon.maxFormPotencyMul || 1) * (order.announced ? (order.potencyMul || R.order.announceMultiplier) : 1), k = (n) => Math.round(n * mul);
    if (play.type === "heal") for (const u of allies.filter(inArea)) effects.push({ kind: "heal", target: u.id, amount: Math.min(k(play.heal), (u.maxLF ?? u.lf) - u.lf) }), play.status && effects.push({ kind: "status", target: u.id, status: play.status });
    if (play.type === "buff") {
      const who = play.affects === "everyone" ? snap.units.filter(live) : play.radius === 0 ? [summon] : allies.filter(inArea);
      for (const u of who) effects.push({ kind: "status", target: u.id, status: play.status, targetId: order.targetId || null });
      if (play.selfStatus) effects.push({ kind: "status", target: summon.id, status: play.selfStatus, targetId: order.targetId || null });
    }
    if (play.type === "nova") {
      for (const u of hostiles.filter(inArea)) {
        if (play.effect === "dispel") effects.push({ kind: "dispel", target: u.id });
        else if (play.effect === "stun") effects.push({ kind: "stun", target: u.id, points: k(play.stunPoints), resistedByGuard: !!play.guardResists });
        else effects.push({ kind: "damage", target: u.id, potency: k(play.potency), channel: play.channel, announced: true });
      }
      if (play.effect === "dispel") effects.push({ kind: "dispelTiles", tiles, ownerSide: "enemy" });
      if (play.allyHeal) for (const u of allies.filter(inArea)) effects.push({ kind: "heal", target: u.id, amount: Math.min(k(play.allyHeal), (u.maxLF ?? u.lf) - u.lf) });
    }
    return { effects, tiles, event: { kind: "summonUltimate", actor: summon.id, type: play.type, tiles, text: `${def.name}: ${ult.name}. ${play.text}` } };
  }

  // The order is lost if the summon leaves before firing (expired or defeated).
  function orderLost(summon) { return !!(summon.summon?.order && (summon.defeated || (!summon.summon.untimed && summon.summon.turnsLeft <= 0))); }

  // A summon is a fresh body, not a copy of its summoner (Mala, 2026-10-27: a Napoleon called during the Warden Symbiote
  // came out wearing it, and turned into the Warden when it ended; "summons should have their own traits for balance
  // reasons"). The engine builds a summon from the owner's record (liveSummon), so the owner's running state is listed here
  // and never carries over: `drop` fields are removed (a fresh unit does not have them), `fresh()` gives the values a new
  // unit starts with. The engine resets form, traits, status, passives, rites, beads and the rest itself.
  const ownerState = {
    drop: ["learnedForms", "contractActive", "formsEntered", "formVowSpent", "heartScroll", "aura", "vows", "committed", "embodied", "possessedByCourt", "priorSprite", "priorSide", "priorName", "soulOf", "routed",
      "bond", "beloved", "concedeStall", "communed", "lastHit", "pain", "conditions",
      "forceTarget", "forceTargetUntil", "role", "roleBase", "typecast", "orbs", "hunting", "lentForm", "grown",
      "perkMods", "widenedPalace"],   // the perks the player bought work for the player alone (R-20261224-04); a perk that names a companion reads its owner's ranks
      // taunts, the Actor's role clock, boss orbs, a hunt (1.3.467 audit)
    fresh: () => ({ focus: null, teleology: { heading: null, phiDebt: 0, servings: {} }, inspiredBy: {}, summonGroup: null, perkApAdd: 0,
      boss: null, massive: false, size: null, titles: [] }),
  };

  // Applied by the engine's liveSummon after it builds the summon from the owner's record.
  function freshen(summon) {
    summon.form = null; summon.formCooldownUntil = 0; summon.traits = [...(SD.summons[summon.summon?.key]?.traits || [])];   // the form and the traits are the summoner's (Mala, 2026-10-27); a row's own body traits come with it (FW2: the Magical Slug's slimeBody, K2)
    for (const k of ownerState.drop) delete summon[k];
    return Object.assign(summon, ownerState.fresh());
  }

  // Familiar callers (K1, claude-familiar-choice-spec FAMILIARS.md 13.2 O1; Mala, 2026-11-07: "Most characters dont have
  // familiars unless they have a trait that allows them to summon familiars or if its a part of their class"; replaces
  // decision b, 2026-11-05, any player-side character). A player-side unit calls only if it is the player character
  // (id "player"), carries Keeps a Familiar (familiarKeeper), or its class row lists `familiars`. The menu, readiness,
  // the action, the AI and dream calls all ask this one question. Called things never call back.
  const traitIds = (actor) => (actor?.traits || []).map((t) => (typeof t === "string" ? t : t?.id));
  const classFamiliars = (actor) => { const f = CD?.classes?.[actor?.character]?.familiars; return Array.isArray(f) && f.length ? f : null; };
  const callsPalace = (actor) => actor?.side === "player" && !actor?.summon && !actor?.summonBinding && !actor?.monster && !actor?.beast && !actor?.tamed
    && (actor.id === "player" || traitIds(actor).includes("familiarKeeper") || !!classFamiliars(actor));
  // Each caller's own set (O2, O3): the player character keeps the account's list (familiars and dreams) plus the Raven;
  // anyone else gets its class's `familiars`, or the Raven if it has only the trait. Ids with no data row are dropped,
  // so a keeper's set stays empty until the Raven lands (K2). No dream key ever reaches a non-player caller.
  function azizaCoherence(actor) {
    const tenant = actor?.tenant;
    return actor?.id === "player" && tenant?.id === "aziza" && tenant.hostId === actor.id && (!tenant.borrowed || tenant.lendFamiliar) ? tenant.coherence : null;
  }
  function familiarSet(actor, accountList = []) {
    if (!callsPalace(actor)) return [];
    if (actor.id === "player") {   // + a summon a teaching scenario lends for this battle only (lentSummons: the Mosaic, Tandem T2b; R-20261115-15)
      const lent = (actor.lentSummons || []).filter((id) => !!SD.summons[id] && !accountList.includes(id));
      const list = [...accountList, ...lent].filter((id) => !SD.summons[id]?.tenantOnly);
      if (azizaCoherence(actor) != null) list.push("aziza");
      return SD.summons.raven && !list.includes("raven") ? [...list, "raven"] : list;
    }
    return [...new Set(classFamiliars(actor) || ["raven"])].filter((id) => !!SD.summons[id] && !SD.summons[id].tenantOnly);
  }
  // Once per battle, per caller (O5): s.summonUsed keeps the player's calls as bare ids, exactly as before (pacts, death's
  // door and opening summons read them that way), and any other caller's as "<caller>@<id>" ("@", not ":", because dream
  // keys already hold a colon). usedBy gives one caller's bare ids.
  const usedKey = (callerId, id) => (callerId === "player" ? id : `${callerId}@${id}`);
  const usedBy = (used = [], callerId) => (callerId === "player" ? used.filter((k) => !k.includes("@")) : used.filter((k) => k.startsWith(`${callerId}@`)).map((k) => k.slice(callerId.length + 1)));
  // The readiness question for one caller (engine.js summonReadiness): the gate, then canSummon over its own set and calls.
  const NOT_A_CALLER = "Only you, and those who keep a familiar, can call one.";
  function canCall(actor, battle, id, accountList = []) {
    if (!callsPalace(actor)) return { ok: false, reason: NOT_A_CALLER };
    const coherence = id === "aziza" ? azizaCoherence(actor) : null;
    if (id === "aziza") {
      if (coherence == null) return { ok: false, reason: "House Aziza before calling her." };
      if (battle.active?.includes("summon-aziza")) return { ok: false, reason: "Aziza is already on the field." };
    }
    { const unfit = Tandem ? Tandem.admission(id, SD.summons[id]) : []; if (unfit.length) return { ok: false, reason: `Not admitted as a tandem: ${unfit[0]}.` }; }   // Tandem T1: a tandem row that fails admission cannot be called
    const result = canSummon({ ...battle, used: usedBy(battle.used, actor.id) }, id, { unlocked: familiarSet(actor, accountList) });
    return result.ok && coherence != null ? { ...result, coherence, duration: SD.azizaStage(coherence).duration } : result;
  }
  // Familiar call effects (FW1, cursor-familiar-art-wave-spec; R-20261204-33): a row's callEffect lands once, when the familiar is
  // called, on the nearest foe within its range of the landing tile: reveal = concealment ends within range and the nearest foe is
  // Exposed (damage.js x1.25) until its next turn; disrupt = Stagger. FW2: slime = K2 slime on the landing tile and the four beside it
  // (the FW1 -1 move is gone); glide = the familiar flies until its first turn ends; steal = a field item before the Stagger.
  // ownerTurns ticks at the start of the foe's turn, so +2 is live through that turn (the engine's own stagger length, 1 for Iron Jaw
  // or Vat Grown, conditions.js staggerTurns). H is the actions host: dist, log, eatShock, hasTrait, seedSlime, pickupRules.
  function applyCallEffect(s, summon, H) {
    const fx = SD.summons[summon?.summon?.key]?.callEffect;
    if (!fx) return null;
    if (fx.steal && stealPickup(s, summon, fx, H)) return null;   // FW2: the Monkey steals first; its Stagger is the fallback below
    if (fx.kind === "slime") {   // FW2 (R-20261204-33, -59): the Slug's call lays K2 slime (engine/resolve.js seedSlime: 3 rounds, +2 AP a step for any mover but the Slug)
      const laid = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => [summon.x + dx, summon.y + dy]).filter(([x, y]) => H.seedSlime?.(s, summon, x, y));
      if (laid.length) H.log(s, { kind: "effect", actor: summon.id, tiles: laid, text: `${summon.name} spreads a glimmering slime around itself (${laid.length} tiles).`, why: [fx.text] });
      return null;
    }
    const near = (u) => H.dist(s, summon.x, summon.y, u.x, u.y);
    const foes = Object.values(s.actors).filter((u) => u && !u.defeated && !u.notArrived && u.side !== summon.side && u.side !== "bystander" && u.side !== "civilian" && !u.civilian && near(u) <= fx.range);
    const hidden = (u) => { const c = u.status?.concealed; return !!c && (c.until == null || c.until >= (u.ownerTurns || 0)); };
    const seen = fx.kind === "reveal" ? foes.filter(hidden) : [];
    for (const u of seen) { H.Stealth?.noteReveal(s, summon, u, "familiarCall"); delete u.status.concealed; }
    const t = foes.filter((u) => !hidden(u)).sort((p, q) => near(p) - near(q) || (p.id < q.id ? -1 : 1))[0] || null;
    let text = null;
    if (t && fx.kind === "reveal") { t.status.exposed = { owner: t.id, by: summon.id, expiresAt: (t.ownerTurns || 0) + 1,   // on the foe's clock, so it lasts until that foe's next turn as the text says; `by` is whom it spares (damage.js)
       why: `${summon.name} watches it: incoming damage ×1.25 from anyone but the ${summon.name}.` }; text = `${summon.name} leaves ${t.name} Exposed${seen.length ? ` and reveals ${seen.map((u) => u.name).join(", ")}` : ""}.`; }
    else if (t && fx.kind === "disrupt" && !H.eatShock?.(s, t, "stagger")) { t.status.stagger = { label: "Stagger", owner: t.id, expiresAt: (t.ownerTurns || 0) + (H.hasTrait?.(t, "ironJaw") || H.hasTrait?.(t, "vatGrown") ? 1 : 2) }; text = `${summon.name} bowls into ${t.name}: Staggered.`; }
    else if (seen.length) text = `${summon.name} reveals ${seen.map((u) => u.name).join(", ")}.`;
    if (text) H.log(s, { kind: "effect", actor: summon.id, target: t?.id || null, text, why: [fx.text] });
    if (fx.glide) { summon.winged = true; summon.summon.gliding = true; H.log(s, { kind: "effect", actor: summon.id, text: `${summon.name} glides in: it flies until the end of its first turn.`, why: [fx.text] }); }   // FW2: class-runtime isFlyer reads winged; endGlide clears it
    return t ? t.id : null;
  }
  // FW2 (cursor-familiar-art-wave-spec, R-20261204-59): the Monkey's call steals first. The nearest field pickup within range of its
  // landing tile goes to its caller, through the same collect the engine uses when a unit steps on one (terrain/pickups.js collect),
  // so a full pack refuses it the ordinary way. Nothing in reach, or no room: the call falls back to its Stagger (applyCallEffect).
  function stealPickup(s, summon, fx, H) {
    const P = H.pickupRules, owner = s.actors[summon.summon?.owner];
    if (!P?.collect || !owner || owner.defeated) return false;
    const near = (p) => H.dist(s, summon.x, summon.y, p.x, p.y);
    const p = (s.arena?.pickups || []).filter((q) => !q.relic && near(q) <= fx.range).sort((a, b) => near(a) - near(b) || (a.id < b.id ? -1 : 1))[0];
    if (!p) return false;
    const got = P.collect(s.arena, { id: owner.id, name: owner.name, x: p.x, y: p.y }, owner.inventory || [], owner.inventoryCapacity);
    if (got.event?.kind !== "pickup") return false;
    s.arena = got.arena; owner.inventory = got.inventory;
    H.log(s, { kind: "pickup", actor: owner.id, tiles: [[p.x, p.y]], text: `${summon.name} snatches ${got.event.text.replace(/^.* picks up /, "").replace(/\.$/, "")} for ${owner.name}.`, why: [fx.text] });
    H.scenarioPickup?.(s, owner, got);
    return true;
  }
  // FW2: the Cat-Owl's glide ends with its first own turn (engine/turns.js, end of turn). An actor that flies for another reason never had gliding set.
  function endGlide(s, a, log) {
    if (!a?.summon?.gliding) return false;
    delete a.summon.gliding; delete a.winged;
    if (!a.defeated) log(s, { kind: "effect", actor: a.id, text: `${a.name} lands.` });
    return true;
  }

  // R3 (claude-familiar-choice-spec): a summon buff's player-facing name comes from its status id, not from the key it is
  // stored under (Pax Romana's damage cut is stored as lawsProtection; every moveAdd used to read "New Rules").
  const STATUS_LABELS = { lawsProtection: "The King's Law", boundByLaw: "Bound by the Law", paxRomana: "Pax Romana", newRules: "New Rules",
    openHorizon: "Open Horizon", rememberedThreats: "Remembered Threats", thoughtAndMemory: "Thought and Memory", sharedBurden: "Shared Burden",
    onePossession: "One Possession" };
  const statusLabel = (id, fallback = null) => STATUS_LABELS[id] || fallback;
  return { statusLabel, Tandem, Trial, applyCallEffect, stealPickup, endGlide, callsPalace, familiarSet, usedKey, usedBy, canCall, NOT_A_CALLER, ownerState, freshen, revealTrueForm, revealMaxForm, maxRoom, activeForm, activeUltimate, trueFormTechnique, imaginaryFriendHost, deathDoor, deathDoorChance, deathDoorNeed, available, canSummon, placeSummon, placementTiles, makeSummonActor, afterOwnTurn, pickTarget,
    canOrderUltimate, orderUltimate, resolveUltimate, orderLost, data: SD };
});
