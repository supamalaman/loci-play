"use strict";
// Observer-local knowledge and bounded rewards. AI reads facts only after ordinary Observe pays for them.
(function(root,factory){
  if(typeof module==="object"&&module.exports)module.exports=factory();
  else root.ConceptCombatObservation=factory();
})(typeof self!=="undefined"?self:this,function(){
  const has=(a,id)=>(a.traits||[]).some(t=>(t.id||t)===id);
  const nature=a=>["hiker","botanist","horticultureExpertise","steward","plantKin","greenThumb","understandingGaia"].some(id=>has(a,id));
  const botanist=a=>has(a,"botanist")||has(a,"horticultureExpertise");
  function knowledge(s,a,write=false){
    const all=s.insight?.knowledge||{};
    if(write)return (((s.insight ||= {}).knowledge ||= {})[a.id] ||= {});
    return all[a.id]||{};
  }
  function cognitive(s,a,write=false){
    if(a.id==="player")return s.insight.cognitive;
    if(write)return (s.insight.observers ||= {})[a.id] ||= {subjects:{},kinds:{}};
    return s.insight.observers?.[a.id]||{subjects:{},kinds:{}};
  }
  function setCognitive(s,a,c){if(a.id==="player")s.insight.cognitive=c;else(s.insight.observers ||= {})[a.id]=c;}
  function plantBook(s,a,write=false){
    if(a.id==="player")return s.communion;
    if(write)return (s.communion.observers ||= {})[a.id] ||= {familiarity:{},closed:{}};
    return s.communion.observers?.[a.id]||{familiarity:{},closed:{}};
  }
  // Tsukumogami (Muse Berry BD): the same shape for structures. No `closed`: a wrong answer spends the
  // cost and the structure stays asleep, but it never closes (docs/tsukumogami.md §3). `warned` is the
  // once-per-battle "not you" before a non-Animist invests.
  function structureBook(s,a,write=false){
    if(a.id==="player")return s.tsukumogami;
    if(write)return (s.tsukumogami.observers ||= {})[a.id] ||= {familiarity:{},warned:false};
    return s.tsukumogami.observers?.[a.id]||{familiarity:{},warned:false};
  }
  function discoveries(s,a,target){return s.discernment?.[a.id]?.[target]?.length||0;}
  // A fact is recorded only after a paid observation or a successful verification has resolved.
  // Receipts belong to actors; shared facts do not count as personal Discernment or practice.
  const enabled=s=>s.rules.knowledgeSharing!==false;
  const entryKey=subject=>subject||"_field";
  function readEntries(s,actorId,subject){
    return s.insight?.knowledge?.[actorId]?._entries?.[entryKey(subject)]||null;
  }
  function ensureEntries(s,actorId,subject,entryId=null){
    const viewer=(((s.insight ||= {}).knowledge ||= {})[actorId] ||= {});
    if(entryId) {
      const order=(viewer._order ||= []);
      if(!order.includes(entryId))order.push(entryId);
    }
    const bySub=(viewer._entries ||= {});
    return (bySub[entryKey(subject)] ||= {});
  }
  function recordFact(s,a,fact,method="observe") {
    if((!enabled(s)&&fact?.kind!=="site")||!a||!fact||!fact.id)return false;
    if(readEntries(s,a.id,fact.subject)?.[fact.id]||(s.insight?.knowledge?.[a.id]?._order||[]).includes(fact.id)||s.findings?.holders?.[a.id]?.[fact.id])return false;
    const origin=fact.origin||a.id, originName=fact.originName||a.name;
    const entry={...fact,origin,originName,via:a.id,viaName:a.name,method,round:s.round};
    ensureEntries(s,a.id,fact.subject,fact.id)[fact.id]=entry;
    const db=s.findings ||= {facts:{},holders:{}};
    const book=db.holders[a.id] ||= {};
    db.facts[fact.id] ||= {...fact,origin,originName,method,round:s.round};
    book[fact.id]={via:a.id,viaName:a.name,round:s.round,method};
    return true;
  }
  function recordDemonstrated(s,a,subject,trait) {
    if(!subject||!trait)return false;
    const name=s.actors?.[subject]?.name||subject;
    return recordFact(s,a,{id:`demonstrated:${subject}:${trait}`,kind:"demonstrated",subject,trait,text:`${name} demonstrated ${trait}.`},"demonstrated");
  }
  function recordCards(s,a,subject,cards,method="observe") {
    for(const card of cards||[])recordFact(s,a,{id:`card:${subject}:${card.id}`,kind:"card",subject,card:card.id,text:card.text||card.tell||card.id},method);
  }
  function validFact(s,f) {
    if(!f)return false;
    if(f.kind==="site") return true;
    if(f.kind==="trap") {const t=s.traps?.[f.index];return !!t&&!t.spent&&t.owner===f.owner&&t.x===f.at[0]&&t.y===f.at[1];}
    if(f.kind==="plant") {const o=s.arena.objects?.find(o=>o.id===f.subject);return !!o&&!o.dead&&o.hp>0&&o.type===f.type;}
    if(f.kind==="structure") {const o=s.arena.objects?.find(o=>o.id===f.subject);return !!o&&o.kind==="object"&&o.hp>0&&o.type===f.type;}
    if(f.kind==="facedown") return ["player","enemy"].some((side)=>(s.mystery?.[side]||[]).some((c)=>c.unitId===f.subject&&(f.n==null||c.n===f.n)&&c.trigger===f.trigger&&(f.cardId?c.kind==="card"&&c.cardId===f.cardId:c.kind!=="card"&&c.ability===f.ability)));   // I4b: a read ends when its card fires, is ripped or expires
    if(f.kind==="lot") return !!s.stakes&&s.stakes.leaderId===f.subject&&s.stakes.state==="agreed";   // I4b: the concealed lot stays known while the wager stands
    if(f.kind==="location") {const u=s.actors[f.subject];return !!u&&!u.defeated&&u.x===f.at[0]&&u.y===f.at[1];}
    if(f.kind==="evidence") return (s.cls?.lawEvidence?.[f.accused]?.[f.owner]||[]).some(e=>e.id===f.entry&&e.grade==="found");   // P1 (R-20261121-18): the witness's statement, once taken, stands while the breach is on the ledger, even if the plant or structure is later destroyed; serving the sentence ends it
    // Investigate U3: a count verdict stays shareable for the rest of the battle.
    if(f.kind==="verdict") return true;
    if(f.kind==="deep") return !f.subject||!!s.actors?.[f.subject]||!!(s.arena?.objects||[]).some(o=>o.id===f.subject);
    if(f.kind==="demonstrated") return !!(f.subject&&f.trait&&s.actors?.[f.subject]);
    if(f.kind==="card") return !!s.insight?.decks?.[f.subject]?.cards.some(c=>c.id===f.card);
    return false;
  }
  function entriesOf(s,a,subject=null,kind=null) {
    if(!a)return [];
    const viewer=s.insight?.knowledge?.[a.id];
    const bySub=viewer?._entries||{};
    const buckets=subject!=null?[bySub[entryKey(subject)]]:Object.values(bySub);
    const byId={};
    for(const bucket of buckets)for(const e of Object.values(bucket||{}))if(e?.id)byId[e.id]=e;
    const out=[], seen=new Set();
    const push=e=>{
      if(!e||seen.has(e.id))return;
      seen.add(e.id);
      if(kind&&e.kind!==kind)return;
      if(validFact(s,e))out.push(e);
    };
    for(const id of viewer?._order||[])push(byId[id]);
    for(const e of Object.values(byId))push(e);
    return out;
  }
  function factsOf(s,a){
    const out=[], seen=new Set();
    for(const e of entriesOf(s,a)) { seen.add(e.id); out.push(e); }
    for(const id of Object.keys(s.findings?.holders?.[a?.id]||{})) {
      if(seen.has(id))continue;
      const f=s.findings.facts?.[id];
      if(validFact(s,f)) { seen.add(id); out.push(f); }
    }
    return out;
  }
  function share(s,from,receivers,h) {
    if(!enabled(s))return 0;
    let count=0;
    for(const f of factsOf(s,from))for(const to of receivers) {
      if(to.id===from.id||to.side!==from.side||!eligible(to)||to.notArrived||to.escaped)continue;
      if(readEntries(s,to.id,f.subject)?.[f.id]||(s.insight?.knowledge?.[to.id]?._order||[]).includes(f.id)||s.findings?.holders?.[to.id]?.[f.id])continue;
      if(f.kind==="card") {
        const all=knowledge(s,to,true),deck=s.insight.decks[f.subject];
        const k=all[f.subject] ||= h.insightRules.spawnKnowledge(deck);
        if(k.revealed.includes(f.card))continue;
        k.revealed.push(f.card);
      } else if(f.kind==="plant") {
        // Observe teaches: a scout who studied a plant passes its study note on with the familiarity.
        const pb=plantBook(s,to,true),book=pb.familiarity,fam=f.familiarity||0;
        if((book[f.subject]||0)>=fam&&!f.clue)continue;
        if(fam>(book[f.subject]||0))book[f.subject]=fam;
        if(f.clue)(pb.clues ||= {})[f.subject]=true;
      } else if(f.kind==="structure") {
        // Observe teaches O2a: a scout who studied a structure passes its study note on with the familiarity.
        const sb=structureBook(s,to,true),book=sb.familiarity,fam=f.familiarity||0;
        if((book[f.subject]||0)>=fam&&!f.clue)continue;
        if(fam>(book[f.subject]||0))book[f.subject]=fam;
        if(f.clue)(sb.clues ||= {})[f.subject]=true;
      } else if(f.kind==="trap") {
        const t=s.traps[f.index],key=`${t.x},${t.y}:${t.ownerSide||"?"}`;
        (to.trapSeen ||= {})[key]=true;
      }
      ensureEntries(s,to.id,f.subject,f.id)[f.id]={...f,via:from.id,viaName:from.name,round:s.round,method:"report"};
      const db=(s.findings ||= {facts:{},holders:{}});
      db.facts[f.id] ||= {...f};
      (db.holders[to.id] ||= {})[f.id]={via:from.id,viaName:from.name,round:s.round,method:"report"};count++;
      h.log(s,{kind:"knowledgeShare",actor:from.id,target:to.id,fact:f.id,subject:f.subject,
        text:`${to.name} learns from ${from.name}: ${f.text}`,
        why:["Reported knowledge unlocks its normal tactical uses, but grants no personal observation bonus or study practice."]});
    }
    return count;
  }
  // Observe teaches O2a: one next-step vocabulary for every Observe kind (mirror of the Workshop clarity spec's
  // next-step line: a pure first-match-wins table returning {text, path}). The caller carries the live numbers in the
  // subject; path is the menu road (null when there is nowhere to go yet). Null when the result names no next step.
  const NEXT_RULES = [
    [(x) => x.kind === "unit" && x.imitable, () => ({ text: "Next: you can Imitate it from this menu.", path: "Observe ▸ Imitate" })],
    [(x) => x.kind === "place", (x) => ({ text: `Next: Gaia warns at ${x.warnAt} wounds. Commune with plants here, or keep wounds under ${x.warnAt}.`, path: null })],
    [(x) => x.kind === "dream", (x) => ({ text: `Next: name it from Rituals ▸ Dreams${x.cost != null ? ` · ${x.cost} AP` : ""}.`, path: "Rituals ▸ Dreams" })],
    [(x) => x.kind === "summon", () => ({ text: "Next: call it from Rituals ▸ Call a familiar — one wrong choice is struck.", path: "Rituals ▸ Call a familiar" })],
    [(x) => (x.kind === "plant" || x.kind === "structure") && x.closed, () => ({ text: "It will not answer you again this battle.", path: null })],
    [(x) => (x.kind === "plant" || x.kind === "structure") && x.ready, (x) => ({ text: `Next: approach and ${x.deed}. ${x.dist <= x.range ? "You are beside it" : `Stand beside the ${x.common} (${x.dist} tiles away)`}, then Rituals ▸ ${x.ritual} · ${x.ap} AP + ${x.phi} ΦF. It will ask what you just learned.`, path: `Rituals ▸ ${x.ritual}` })],
    [(x) => x.kind === "plant" || x.kind === "structure", (x) => ({ text: `Next: observe again. ${x.need - x.fam} more familiarity (about ${Math.max(x.step, (x.need - x.fam - (x.bonus || 0)) * x.step)} AP).`, path: "Observe" })],
  ];
  function nextStep(subject) { for (const [fits, line] of NEXT_RULES) if (subject && fits(subject)) return line(subject); return null; }
  function findingNoteOptions(s,a) {
    if(!enabled(s)||!a||a.id!=="player"||a.defeated)return [];
    const noted=new Set((s.findingNotes||[]).map(n=>n.id));
    return factsOf(s,a).filter(f=>!noted.has(f.id)).map(f=>({id:f.id,name:f.text,source:s.findings?.holders?.[a.id]?.[f.id]||{via:f.via||f.origin,viaName:f.viaName||f.originName,round:f.round,method:f.method}}));
  }
  function credit(s,a,target,facts,h){
    recordCards(s,a,target.id,facts,"observe");
    (s.observationTurns ||= {})[a.id]=a.ownerTurns;
    if(!has(a,"discernment")||a.side===target.side||target.category==="bystander")return;
    const list=((s.discernment ||= {})[a.id] ||= {})[target.id] ||= [];
    for(const f of facts||[])if(!f.open&&!list.includes(f.id)&&list.length<5)list.push(f.id);
    if(list.length)h.log(s,{kind:"discernment",actor:a.id,target:target.id,text:`${a.name}'s Discernment: ${list.length} discoveries about ${target.name}, +${list.length*5}% direct damage.`});
  }
  function damageBonus(s,a,target,inst){
    if(!a||!target||!has(a,"discernment")||a.side===target.side||!inst?.ability||inst.environmental||inst.performanceEcho||a.summon||a.communed||a.beast)return 1;
    return 1+Math.min(5,discoveries(s,a,target.id))*.05;
  }
  function eligible(a){return a&&!a.defeated&&!a.notArrived&&a.category!=="bystander"&&!a.summon&&!a.communed&&!a.awakened&&!a.beast&&!a.dream;}
  function hidden(s,a,subject,h){
    const deck=s.insight?.decks?.[subject],know=knowledge(s,a)[subject]||(deck&&h.insightRules.spawnKnowledge(deck));
    return deck&&know?deck.cards.filter(c=>!know.revealed.includes(c.id)).length:0;
  }
  // In danger (hit since the last round, or under 40% LF) a plant-based fighter stops walking to and studying plants and
  // reading the place; communing stays at full value, since a plant that answers now is a bodyguard (Mala, 2026-10-14).
  const inDanger=(s,a)=>a.lf<a.maxLF*0.4||(a.lastHit&&s.round-a.lastHit.round<=1);
  const DANGER_MUL=0.25;
  // A moss (p.field) is skipped: in v1 the computer never seeds living ground (claude-bryophyte-spec, Reach table).
  function plantPlan(s,a,h){
    if(!h.Communion||!eligible(a))return [];
    if(!nature(a))return [];   // an interest in plants is a trait, on either side (R-20261213-81; was: everyone on the player's side, 2026-10-20)
    const book=plantBook(s,a),active=Object.values(s.actors).filter(u=>u.communed?.owner===a.id&&!u.defeated).length;
    if(active>=h.Communion.rules.maxActive)return [];
    const reachable=h.paths(s,a.x,a.y,999,"move"),out=[];
    for(const o of s.arena.objects||[]){
      const p=o.kind==="plant"&&!o.dead&&o.hp>0&&!book.closed[o.id]&&h.Communion.profile(o.type);
      if(!p||p.field||h.actorAt(s,o.x,o.y)||a.pf+h.communeDiscount(a)<p.phi||!h.dreamSame(s,a.x,a.y,o.x,o.y))continue;
      const adjacent=[[o.x+1,o.y],[o.x-1,o.y],[o.x,o.y+1],[o.x,o.y-1]].map(at=>({at,path:reachable.pathTo(...at)})).filter(v=>v.path);
      adjacent.sort((x,y)=>x.path.length-y.path.length);
      if(!adjacent.length)continue;
      const goal=adjacent[0],d=h.dist(s,a.x,a.y,o.x,o.y),f=book.familiarity[o.id]||0;
      if(f>=p.need&&d<=h.Communion.rules.range&&a.tempo>=h.Communion.rules.communeAp){
        const q=h.Communion.questionFor(o,s.seed);   // Observe teaches: the same pinned question the engine asks
        if(q)out.push({action:{type:"commune",actor:a.id,object:o.id,questionId:q.id,answer:q.answer},value:36+(botanist(a)?8:0)+Math.min(8,p.hp/5)});
      }else if(f<p.need&&d<=h.Communion.rules.observeRange+(a.passives?.studyRangeAdd||0)&&(d<=1||h.hasSight(s,a.x,a.y,o.x,o.y))&&a.tempo>=h.Communion.rules.observeStep){
        const bonus=(has(a,"hiker")?h.Communion.rules.hikerBonus:0)+(has(a,"botanist")?h.Communion.rules.botanist.observeBonus:0);
        const invest=Math.min(h.Communion.rules.observeMax,Math.max(h.Communion.rules.observeStep,(p.need-f-bonus)*h.Communion.rules.observeStep));
        if(a.tempo>=invest)out.push({action:{type:"observePlant",actor:a.id,object:o.id,invest},value:((botanist(a)?26:14)-Math.min(8,goal.path.length-1))*(inDanger(s,a)?DANGER_MUL:1)});
      }
      // A future ally's full paid turn is valuable; score progress toward an actual adjacent arrival site.
      if(d>1){
        const moves=h.moveOptions(s,a.id).filter(m=>m.path&&m.path.every(([x,y])=>h.tileAt(s,x,y).hazard<=0||!h.tileAt(s,x,y).hazard));
        const along=moves.filter(m=>goal.path.some(p=>p[0]===m.to[0]&&p[1]===m.to[1])).sort((x,y)=>goal.path.findIndex(p=>p[0]===y.to[0]&&p[1]===y.to[1])-goal.path.findIndex(p=>p[0]===x.to[0]&&p[1]===x.to[1]));
        if(along[0])out.push({action:{type:"move",actor:a.id,to:along[0].to,observationGoal:o.id},value:((botanist(a)?23:11)-Math.min(10,goal.path.length/2))*(inDanger(s,a)?DANGER_MUL:1)});
      }
    }
    return out;
  }
  // Tsukumogami (docs/tsukumogami.md §6): an AI Animist values awakening the biggest eligible structure
  // within reach when it has the AP and ΦF. Enemies can be Animists, so both sides plan; the trait alone
  // gates (no nature rule as for plants). Commune value scores expected damage over its rounds (strike ×
  // rounds) against ΦF cost — provisional weights, flagged for Mala's overrule with the rest of slice 6.
  function structurePlan(s,a,h){
    if(!h.Tsukumogami||!eligible(a))return [];
    if(!has(a,"animist"))return [];   // non-Animists can study but never wake; the AI skips both
    const book=structureBook(s,a),active=Object.values(s.actors).filter(u=>u.awakened&&!u.defeated&&u.awakened.owner===a.id).length;
    if(active>=h.Tsukumogami.rules.maxActive)return [];
    const reachable=h.paths(s,a.x,a.y,999,"move"),out=[];
    for(const o of s.arena.objects||[]){
      const p=o.kind==="object"&&!o.protected&&o.hp>0?h.Tsukumogami.profile(o.type):null;
      if(!p||h.actorAt(s,o.x,o.y)||a.pf+h.communeDiscount(a,"structure")<p.phi||!h.dreamSame(s,a.x,a.y,o.x,o.y))continue;
      const adjacent=[[o.x+1,o.y],[o.x-1,o.y],[o.x,o.y+1],[o.x,o.y-1]].map(at=>({at,path:reachable.pathTo(...at)})).filter(v=>v.path);
      adjacent.sort((x,y)=>x.path.length-y.path.length);
      if(!adjacent.length)continue;
      const goal=adjacent[0],d=h.dist(s,a.x,a.y,o.x,o.y),f=book.familiarity[o.wreckId || o.id]||0;
      if(f>=p.need&&d<=h.Tsukumogami.rules.range&&a.tempo>=h.Tsukumogami.rules.communeAp){
        const q=h.Tsukumogami.questionFor(o,s.seed);   // Observe teaches: the same pinned question the engine asks
        if(q)out.push({action:{type:"communeStructure",actor:a.id,object:o.id,questionId:q.id,answer:q.answer},value:30+h.Tsukumogami.rules.strikeBySize[p.size]*h.Tsukumogami.rules.rounds-p.phi*2});
      }else if(f<p.need&&d<=h.Tsukumogami.rules.observeRange+(a.passives?.studyRangeAdd||0)&&(d<=1||h.hasSight(s,a.x,a.y,o.x,o.y))&&a.tempo>=h.Tsukumogami.rules.observeStep){
        const invest=Math.min(h.Tsukumogami.rules.observeMax,Math.max(h.Tsukumogami.rules.observeStep,(p.need-f)*h.Tsukumogami.rules.observeStep));
        if(a.tempo>=invest)out.push({action:{type:"observeStructure",actor:a.id,object:o.id,invest},value:(26-Math.min(8,goal.path.length-1))*(inDanger(s,a)?DANGER_MUL:1)});
      }
      // A future ally's full paid turn is valuable; score progress toward an actual adjacent arrival site.
      if(d>1){
        const moves=h.moveOptions(s,a.id).filter(m=>m.path&&m.path.every(([x,y])=>h.tileAt(s,x,y).hazard<=0||!h.tileAt(s,x,y).hazard));
        const along=moves.filter(m=>goal.path.some(p=>p[0]===m.to[0]&&p[1]===m.to[1])).sort((x,y)=>goal.path.findIndex(p=>p[0]===y.to[0]&&p[1]===y.to[1])-goal.path.findIndex(p=>p[0]===x.to[0]&&p[1]===x.to[1]));
        if(along[0])out.push({action:{type:"move",actor:a.id,to:along[0].to,observationGoal:o.id},value:(23-Math.min(10,goal.path.length/2))*(inDanger(s,a)?DANGER_MUL:1)});
      }
    }
    return out;
  }
  // rules.hype: an unchecked Hypebeast (Diffusion + Deception) this unit still believes AND has already lost action
  // points to. Until it has felt something is off it has no reason to check; a curious unit may look anyway.
  const hyped=(s,a,t)=>!!s.rules.hype&&a.status?.hypeFelt===t.id&&t.primary==="diffusion"&&t.secondary==="deception"&&!(t.hype?.seenBy||[]).includes(a.id)&&!s.rules.hype.mindless.some(k=>a[k]);
  function options(s,a,h){
    if((!eligible(a)&&!(a.summon&&has(a,"messenger")))||s.rules.observationAi===false)return [];   // R2: a Messenger summon observes (unit + place; plant/structure plans self-gate on eligible, so they stay shut)
    const out=plantPlan(s,a,h);
    out.push(...structurePlan(s,a,h));
    if (s.site && (a.goal === "dig" || (s.rules.observation?.ai?.investigate?.traits || []).some(id => has(a, id)))) {
      const worth = a.goal === "dig" ? 28 : 14;
      for (const at of s.site.tiles) {
        const layer = s.site.stacks[at.join(",")]?.[0];
        if (!layer || layer.documentedBy[a.side] || layer.lostFor[a.side]) continue;
        const d = h.dist(s, a.x, a.y, ...at);
        if (d <= 1 && a.tempo >= 20 && h.hasSight(s, a.x, a.y, ...at)) out.push({ action: { type: "documentContext", actor: a.id, at }, value: worth });
        else if (d > 1) {
          const routes = h.paths(s, a.x, a.y, 999, "move");
          const goals = [[at[0]+1,at[1]],[at[0]-1,at[1]],[at[0],at[1]+1],[at[0],at[1]-1]].map(p => routes.pathTo(...p)).filter(Boolean).sort((x,y) => x.length-y.length);
          const path = goals[0];
          const moves = path && h.moveOptions(s, a.id).filter(m => m.path && m.path.every(([x,y]) => !h.tileAt(s,x,y).hazard) && path.some(p => p[0] === m.to[0] && p[1] === m.to[1]));
          const move = moves?.sort((x,y) => path.findIndex(p => p[0] === y.to[0] && p[1] === y.to[1]) - path.findIndex(p => p[0] === x.to[0] && p[1] === x.to[1]))[0];
          if (move) out.push({ action: { type: "move", actor: a.id, to: move.to, observationGoal: `site:${at.join(",")}` }, value: Math.max(1, worth - 4) });
        }
      }
    }
    const studied=s.observationTurns?.[a.id]===a.ownerTurns;
    if(!studied&&h.insightRules&&a.tempo>=20){
      if((a.observes||0)<3)for(const t of Object.values(s.actors))if(t.id!==a.id&&!t.defeated&&!t.notArrived&&t.side!==a.side&&t.category!=="bystander"&&h.dreamSame(s,a.x,a.y,t.x,t.y)&&h.hasSight(s,a.x,a.y,t.x,t.y)&&(hidden(s,a,t.id,h)>0||hyped(s,a,t))){   // three studies per battle: keeps the ~2.6 avg, kills the 22-spikes
        if(has(a,"discernment")&&discoveries(s,a,t.id)>=5)continue;
        const detail=a.focus?.target===t.id&&(a.focus.expiresAt??0)>a.ownerTurns&&a.focus.detail;   // a retained detail is worth cashing in
        const worth=Math.max(0,...Object.entries(s.rules.observation?.ai?.traits||{}).filter(([id])=>has(a,id)&&!(id==="scout"&&(a.scoutObserves||0)>=3)).map(([,v])=>v),detail?1:0);   // a scout stops ranging once it has its three
        if(hyped(s,a,t)){out.push({action:{type:"observe",actor:a.id,target:t.id,invest:20},value:Math.max(worth,s.rules.hype.ai.observe)});continue;}   // anyone will check a Hypebeast: it is the counter
        { const dk=s.insight?.decks?.[t.id],kk=knowledge(s,a)[t.id]||(dk&&h.insightRules.spawnKnowledge(dk));   // Boss keys: anyone studies a foe with unrevealed Keys (capped curiosity, not obsession)
          const nKeys=dk&&kk?dk.cards.filter(c=>c.kind==="key"&&!kk.revealed.includes(c.id)).length:0;
          if(nKeys>0&&worth===0)out.push({action:{type:"observe",actor:a.id,target:t.id,invest:20},value:Math.min(6,2+nKeys)}); }
        if(worth>0)out.push({action:{type:"observe",actor:a.id,target:t.id,invest:20},value:worth});   // no inclining trait, no study
        { const IA=s.rules.observation?.ai?.investigate,V=h.insightRules.data?.rules?.investigate;   // Investigate I2 (R-20261201-11): the deep look, for the five studying traits only
          const deep=IA&&V&&h.insightRules.investigate?Math.max(0,...IA.traits.filter((id)=>has(a,id)&&!(id==="scout"&&(a.scoutObserves||0)>=3)).map((id)=>s.rules.observation.ai.traits[id]||0)):0;
          if(deep>0&&a.tempo>=V.minAP&&hidden(s,a,t.id,h)>=(IA.minHidden??2)&&!h.threatened?.(s,a))out.push({action:{type:"investigate",actor:a.id,target:t.id},value:deep+(V.depthBonus||0)}); }   // never under threat: it spends the turn
      }
      if(nature(a)&&h.Climate&&s.weatherState&&!inDanger(s,a)){
        const deck=h.Climate.placeDeck(h.moduleArena(s.arena),s.weatherState,{seed:s.seed}),know=knowledge(s,a)[deck.subject.key]||h.insightRules.spawnKnowledge(deck);
        const pv=s.rules.observation?.ai?.place||{botanist:12,base:9};
        if(deck.cards.some(c=>!know.revealed.includes(c.id)))out.push({action:{type:"observePlace",actor:a.id,invest:20},value:botanist(a)?pv.botanist:pv.base});
      }
    }
    return out;
  }
  // `shows` is the trait tag the AI adds to its chosen action; it is not part of what the action is.
  const plain=action=>{const {shows,actionValue,...rest}=action||{};return JSON.stringify(rest);};
  function value(s,a,action,h){return options(s,a,h).find(o=>plain(o.action)===plain(action))?.value??0;}
  // Observe teaches O3: the first-look system note per observe kind, two sentences each. The UI shows it once per
  // account (never in test battles) and the codex keeps it; the summon row wires when O2c lands its observe kind.
  const SYSTEM_NOTES={
    plant:{title:"Communing",text:"Observing a plant teaches you its answers: each look raises familiarity, and a plant you know well can be communed with from Rituals. Stand beside it and perform the ritual — it will ask what you just learned."},
    structure:{title:"Waking",text:"Old structures house tsukumogami, spirits that wake for an Animist who studied them: observe one until it is ready, then stand beside it and wake it from Rituals. It will ask what you just learned."},
    dream:{title:"Dream lessons",text:"Dream monsters are lessons wearing teeth: observing one reveals what it teaches. They fade when the dream closes, or when someone names them."},
    unit:{title:"Studying foes",text:"Observing a fighter reveals how it fights: each study can expose a trait you may imitate, or a weakness to exploit. Spend AP on Observe against a foe to learn its tells before you commit."},
    place:{title:"Reading the ground",text:"Observing the place reads the ground itself: site temper, shelter, and what Gaia tolerates here. Wound the land past her patience and Gaia warns you; commune with plants to stay in her good graces."},
    summon:{title:"Summon questions",text:"Each palace room holds one of your summons' questions: observing a room earns a hint for that summon this battle. Call it from Rituals ▸ Call a familiar — one wrong choice is struck."}};
  const SYSTEM_NOTE_KINDS=Object.keys(SYSTEM_NOTES);
  function systemNoteFor(kind){return SYSTEM_NOTES[kind]||null;}
  // O3 kind mapping (MED-1: Investigate looks are first looks too). `look` carries the battle slices the mapping
  // reads ({ actors, objects }); the investigate-with-object branch mirrors deepLook's own resolution (actions.js),
  // anything not a plant routes to structure exactly as the engine does.
  function observeKindOf(act, look) {
    if (!act) return null;
    if (act.type === "observePlant") return "plant";
    if (act.type === "observeStructure") return "structure";
    if (act.type === "observePlace") return "place";
    if (act.type === "observeSummon") return "summon";
    if (act.type === "investigate" && (act.place || act.object)) {
      if (act.place) return "place";
      return (look?.objects || []).find((o) => o.id === act.object)?.kind === "plant" ? "plant" : "structure";
    }
    if (act.type === "observe" || act.type === "investigate") return look?.actors?.[act.target]?.dream ? "dream" : "unit";
    return null;
  }
  return {recordFact,recordDemonstrated,recordCards,validFact,entriesOf,factsOf,share,findingNoteOptions,has,nature,botanist,knowledge,cognitive,setCognitive,plantBook,structureBook,discoveries,credit,damageBonus,eligible,hidden,plantPlan,options,value,nextStep,systemNoteFor,SYSTEM_NOTE_KINDS,observeKindOf};
});
