"use strict";
// Hover card: everything the VIEWER knows about a unit on the field, and nothing they don't (Mala, 2026-10-08:
// "when I scroll over a character on the field it doesn't give me the data I know about them").
// Pure: reads engine state, never changes it. ui.js tipFor() renders html(knownCard(...)) under the tile line.
//
//   knownCard(s, targetId, { viewer, content, insight, monsters }) → { title, subtitle, sections: [{ label, items: [text] }], hidden, hint }
//   html(card, esc)                                                  → HTML string for the tooltip
//   friend(s, me, t, stance)                                         → is this one of yours? Then nothing about them needs Observing
//                                                                      first (R-20261227-55): knownCard shows the whole sheet, with
//                                                                      techniques(id) and gear(unit) from the caller for their rows
//   campCard(E, id, opts)                                            → the same sheet for the Camp, where there is no battle
//   windowHtml(card, esc)                                            → HTML for the click-to-open unit window (same knowledge,
//                                                                      laid out as a panel: bars, sections, locked rows, intent slot)
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("../status-presentation.js"));
  else root.ConceptCombatHover = factory(root.ConceptCombatStatus);
})(typeof self !== "undefined" ? self : this, function (Status) {
  const KIND = { trait: "Traits", tell: "Tells", weakness: "Weaknesses", state: "Right now", realization: "Realizations", teaching: "What it embodies", contradiction: "Contradictions", key: "Keys" };
  const TROW = { psychology: "Psychological", biology: "Biological", values: "Values", spiritual: "Spiritual" };


  const ORDER = ["Condition", "Concepts", "Techniques", ...Object.values(TROW), "Traits", "Carries", "Gun"];   // a friend's sheet, top to bottom

  function sideLabel(t, viewerSide, stance) {
    if (t.kind === "dreamMonster" || t.dream) return "dream";
    if (t.side === "wild") return "wild";
    if (t.side === "bystander" || t.category === "bystander") return "bystander";   // the Tourist (Mala, 2026-10-17: labelled ENEMY)
    if (stance === "ally" || stance === "enemy" || stance === "neutral") return stance;
    return t.side === viewerSide ? "ally" : "enemy";
  }
  const sideName = (side) => side === "player" ? "your side" : side === "enemy" ? "the opposing side" : `the ${side} side`;

  // Someone who is really on your side (R-20261227-55). A foe bought, taken, turned for a round or playing along goes back to being one, so they
  // keep the ordinary card, and so does anyone who stands with you but would not call you a friend. What a fully Observed card
  // leaves out (whatever lies deeper than looking) stays out here too.
  const friend = (s, me, t, stance = null) => !!me && !!t && t.id !== me.id && t.side === me.side && t.side !== "wild" && t.side !== "bystander" && t.category !== "bystander"
    && stance !== "enemy" && stance !== "neutral" && !t.boughtOut && !t.acquired && !t._entrFlip && !t.convertServeUntil && !t.dream?.imaginaryFriend;

  // A friend's techniques and gear, for knownCard. The price is the engine's own quote, so the sheet says what a cast costs; gear is
  // the items a character always carries (`carriedBy`, the list relicPassives reads) and what is in their pack.
  function kitOf(E, s, content, items = null) {
    const cname = (c) => content?.concepts?.[c]?.name || c;
    const techniques = (id) => (E.availableAbilities(s, id, { answers: true }) || []).map(({ id: aid, m }) => {
      const d = content.abilities[aid] || {}, reach = d.reachText || (m.delivery === "routed" ? `route ≤ ${m.routeBudget}` : m.range ? `range ${m.range}` : "self");
      return { id: aid, name: m.name, price: [`${m.tempoCost} AP`, `${m.cost} ΦF`, m.lfPrice ? `${m.lfPrice} LF` : null].filter(Boolean).join(" · "), text: d.mechanism || "",
        facts: [cname(m.concept), m.tier, reach, d.areaText || (m.area?.shape && m.area.shape !== "single" ? "hits an area" : null), m.potency ? `potency ${+m.potency.toFixed(2)}` : null].filter(Boolean).join(" · ") };
    });
    const line = (it) => it && `${it.name}${it.text ? `: ${it.text}` : ""}`;
    const gear = (u) => [...Object.values(items?.equipment || {}).filter((it) => !it.carriedOnly && (it.carriedBy || []).includes(u.character)), ...(u.inventory || []).map((id) => items?.consumables?.[id])].map(line).filter(Boolean);
    return { techniques, gear };
  }

  // Goodest Boy is a companion action (engine/kaipo.js), outside the ordinary ability list.
  // At Camp use his everyday kit. On the board read what he actually has on.
  function kaipoSections(def, worn, spent = false) {
    if (!def) return [];
    const row = { id: "goodestBoy", name: "Goodest Boy", price: spent ? "Used this battle" : "Once a battle",
      text: `When a friend is under half LF, every friend he can reach recovers up to ${def.goodestHeal} LF and loses one fear.`,
      facts: `Ready after he ends ${def.goodestTurns} turns within ${def.goodestWithin} tiles of a friend.` };
    const clothing = worn.map((id) => ({ kaipoHarness: "Harness", kaipoTag: "Tag" })[id]).filter(Boolean);
    const sections = [{ label: "Techniques", items: [row.name], rows: [row] }];
    if (clothing.length) sections.push({ label: "Wears", items: clothing });
    return sections;
  }

  // A wild animal on the field (s.wild, not an actor): everything here is public (Muse, Mala asked 2026-10-15: wilds need
  // cards like people). Its numbers come from wild/monsters-data.js; its intent is the telegraph everyone can see.
  function wildCard(s, m, data, content) {
    const d = data?.[m.kind] || {}, cname = (c) => content?.concepts?.[c]?.name || c, sections = [], add = (label, items) => { items = items.filter(Boolean); if (items.length) sections.push({ label, items }); };
    const tele = (s.wildTelegraphs || []).find((x) => x.id === m.id);
    add("Condition", [m.lf != null ? `LF ${m.lf}/${m.maxLF}` : null, m.curled ? "Curled up" : null, m.fleeing ? `Leaving: ${m.fleeing}` : null]);
    add("What it is", [d.sci ? `${d.sci}` : null, d.basis || null, d.concept ? `Concept: ${cname(d.concept)}` : null]);
    add("Counter", [(d.counters || []).map(cname).join(", ") || null, d.teaches ? `Teaches: ${d.teaches}` : null]);
    const all = data || {}, eaters = Object.keys(all).filter((k) => all[k].eats?.[m.kind]).map((k) => all[k].name.toLowerCase());   // the food web (W1): what it hunts and what hunts it
    add("Food web", [d.eats ? `Eats: ${Object.keys(d.eats).filter((k) => all[k]).map((k) => all[k].name.toLowerCase()).join(", ")}` : null, eaters.length ? `Hunted by: ${eaters.join(", ")}` : null, m.fed && s.round <= m.fed.until ? "Eating: it will not move or strike unless hurt" : null]);
    return { title: m.name || d.name || m.kind, subtitle: "Wild · hostile to everyone", sections, hidden: 0, hint: "", id: m.id, statuses: [], otherConditions: [],
      vitals: { lf: m.lf ?? null, maxLF: m.maxLF ?? null, pf: null, maxPF: null, ultimate: null }, defeated: !(m.lf > 0), intent: tele?.text || null, noticed: 0, hasDeck: false, wild: true };
  }
  // The most LF a body can hold now: a hurt torso lowers it (engine/injury.js capOf).
  const loadInjury = () => require("../engine/injury.js");   // node only, on first use; the page has the global by then
  const capLF = (s, t) => (typeof module === "object" && module.exports ? loadInjury().pure : globalThis.ConceptCombatInjury)?.capOf(s, t) || t.maxLF;
  function knownCard(s, targetId, { viewer = "player", content = null, insight = null, monsters = null, wild = null, stance = null, hostileSides = null, parley = null, markTrace = null, techniques = null, gear = null } = {}) {
    const t = s.actors?.[targetId];
    if (!t) { const m = (s.wild || []).find((w) => w.id === targetId && w.form === "unit"); return m ? wildCard(s, m, wild, content) : null; }
    const me = s.actors?.[viewer], sections = [], add = (label, items) => { items = items.filter(Boolean); if (items.length) sections.push({ label, items }); };
    if (markTrace && (markTrace.subject === t.id || me?.id === t.id)) {
      const state = markTrace.grey ? markTrace.to ? "Grey trace · last visible link" : "Grey trace · installer out of sight" : "Clear trace";
      add(markTrace.detective ? "Detective’s trace" : "Mark trace", [`Installer · ${markTrace.installer}`, state]);
    }
    const ab = (id) => content?.abilities?.[id];
    const cname = (c) => content?.concepts?.[c]?.name || c;

    const open = friend(s, me, t, stance);   // one of yours: the whole sheet

    // Public: what anyone on the field can see.
    const vitals = [`LF ${t.lf}/${capLF(s, t)}`];
    if (t.pf != null) vitals.push(`ΦF ${t.pf}`);
    if (t.ultimateCharge != null && t.id !== viewer) vitals.push(`ultimate ${Math.round(t.ultimateCharge)}%`);
    const conds = [];
    const statusRows = Status.rows(t, { showParry: t.side === me?.side || !!s.disclosures?.[t.id]?.rebound, showAmbush: t.side === me?.side, actors: s.actors, content, state: s });
    conds.push(...statusRows.map(r => `${r.name}${r.detail ? ` · ${r.detail}` : ""}${!r.icon && r.help ? ` (${r.help})` : ""}`));
    const otherConds = [];
    for (const k of Object.keys(t.conditions || {})) otherConds.push(k === "enraged" ? "ENRAGED (tougher, new moves)" : k);
    if (t.persuaded) otherConds.push("Came to terms (leaves at the end of this turn)");   // Parley
    else if (t.standDownUntil && t.standDownUntil >= s.round) otherConds.push("Standing down (you can try to come to terms)");
    if (t.distracted && t.distracted.until >= s.round) otherConds.push(`Distracted by ${s.actors[t.distracted.by]?.name || "someone"}`);
    if (t.gaiaForm) otherConds.push(t.gaiaForm === "restored" ? "The Living Accord (ally)" : "The Wounded Ground");
    if (t.form?.name) otherConds.push(`Form: ${t.form.name}${t.form.turnsLeft ? ` (${t.form.turnsLeft} turns)` : ""}`);
    if (t.companion?.guest && t.companion.turnsLeft != null) otherConds.push(`Guest clock: ${t.companion.turnsLeft} turn${t.companion.turnsLeft === 1 ? "" : "s"} left`);
    if (t.companion?.guest && t.companion.turnsLeft == null && t.companion.roundsLeft != null) otherConds.push(`Guest clock: ${t.companion.roundsLeft} round${t.companion.roundsLeft === 1 ? "" : "s"} left`);   // SH2 Totem: rounds-based clock
    add("Condition", [vitals.join(" · "), conds.join(", "), otherConds.join(", ")]);
    if (t.gun) add("Gun", [`${t.gun.item} ${t.gun.shots}/${t.gun.cap}`, `range ${t.gun.range}`]);   // Gun system GU1/GU6: magazine + range on the unit card

    // Discernment: your banked damage bonus against this target (observation.js credit()).
    const disc = s.discernment?.[viewer]?.[targetId]?.length || 0;
    if (disc) add("Discernment", [`+${disc * 5}% direct damage (${disc} ${disc === 1 ? "discovery" : "discoveries"})`]);

    // Classic monsters: their folklore is common knowledge (concept, passive, drawback).
    const md = t.monster && monsters?.monsters?.[t.monster];
    if (md) add("Folklore", [`${cname(md.concept)} · ${md.passive.name}: ${md.passive.text}`, `Drawback · ${md.drawback.name}: ${md.drawback.text}`]);

    // Concepts you've seen it use, and techniques: seen in action, and whether their workings are revealed.
    const seen = (s.observedAbilities?.[viewer] || []).filter((id) => {
      const a = ab(id); if (!a) return false;
      return (s.log || []).some((e) => e.kind === "act" && e.actor === t.id && e.ability === id) || (t.abilities || []).includes(id)
        || [t.primary, t.secondary, ...(t.reserve || [])].some((c) => a.concepts?.includes(c));
    });
    const disclosed = s.disclosures?.[t.id] || {};
    if (!open) add("Techniques seen", seen.map((id) => `${ab(id).name} (${cname(ab(id).concepts?.[0])}, ${ab(id).delivery})${disclosed[id] ? " · revealed" : ""}`));
    const usedConcepts = open ? [...new Set([t.primary, t.secondary, ...(t.reserve || [])].filter(Boolean))] : [...new Set(seen.flatMap((id) => ab(id).concepts || []))];
    if (usedConcepts.length) add("Concepts", [usedConcepts.map(cname).join(", ")]);

    // Persuasion: what moves this unit's talk chance, part by part (FAME.md E1; loop 1a19d25e688). Each part
    // shows only when its source is known to the viewer; the total shows only when every nonzero part is
    // known, so a foe card never leaks a hidden trait through the sum.
    if (parley?.persuasionBreakdown) {
      const bd = parley.persuasionBreakdown(t);
      if (bd.parts.length) {
        const isSelf = t.id === viewer || open;
        const rknow = s.insight?.knowledge?.[viewer]?.[t.id];
        const rdeck = (s.insight?.decks?.[t.id]?.cards || []).filter((c) => rknow?.revealed?.includes(c.id) || (!rknow && c.open));
        const knownTraits = new Set([...rdeck.filter((c) => c.kind === "trait").map((c) => c.trait), ...(s.imitated || []).filter((e) => e.actor === t.id).map((e) => e.trait)]);
        const knownConcept = new Set(usedConcepts);
        const show = (p) => isSelf || (p.key === "persuasive" || p.key === "humanExperience" ? knownTraits.has(p.key)
          : p.key === "concept" ? knownConcept.has(p.ref)
          : p.key === "fame" ? t.side === me?.side : p.key === "foughtDirty");   // IR2: a sworn vow is declared aloud, so everyone knows   // role and gear read the build, which only you know fully; fame is your own account's
        const shown = bd.parts.filter(show);
        const label = (p) => p.key === "role" ? (content?.characters?.[p.ref]?.name || p.ref) : p.key === "concept" ? cname(p.ref)
          : p.key === "persuasive" ? "Persuasive" : p.key === "humanExperience" ? "Human Experience"
          : p.key === "legitimacy" ? "Legitimacy" : p.key === "glamour" ? "Glamour" : p.key === "foughtDirty" ? "Fought dirty (Tainted Blade)" : "Fame";
        const items = shown.map((p) => `${label(p)} ${p.value < 0 ? "−" : "+"}${Math.abs(p.value).toFixed(2)}`);
        if (shown.length === bd.parts.length) items.unshift(`Total +${bd.total.toFixed(2)}${bd.capped ? ` (capped at ${bd.cap.toFixed(2)})` : ""}`);
        add("Persuasion", items);
      }
    }

    // AGI Takeoff ledger: public — the adaptation is visible on the field (tiers in damage.js).
    if (t.takeoff) {
      const tk = t.takeoff;
      const lines = Object.entries(tk.exp).map(([k, n]) => {
        const m = n >= 5 ? (k === "strike" ? 0.2 : 0) : n === 0 ? 1 : n <= 2 ? 0.6 : 0.35;
        return `${cname(k)}: seen ${n}×, resist ${Math.round((1 - m) * 100)}%`;
      });
      lines.push(`Takeoff +${(t.ownerTurns || 0) * (tk.completed ? 2 : 1)}${tk.transcended ? " · TRANSCENDED" : ""}${tk.completed ? " · COMPLETE" : ""}`);
      add("Adaptation ledger", lines);
    }

    // Insight: only revealed observations.
    const deck = s.insight?.decks?.[t.id], know = s.insight?.knowledge?.[viewer]?.[t.id];
    let hidden = 0, onlyDeep = false;   // onlyDeep: what is left unnoticed is all deep (Observe cannot reach it; Investigate can)
    // Yourself (Muse, Mala's screenshot 2026-10-15): not a stranger. What you know about yourself, and how much you do not
    // (Observe Self finds it); your own observation deck is what others can learn about you, not a list of locks for you.
    const self = t.id === viewer && s.self?.traits ? s.self.traits : null;
    const peeledTag = (id) => t.traitsOff?.includes(id) ? " (peeled)" : "";
    const catOf = (id) => insight?.data?.traits?.[id]?.category || null;
    const traitRows = (items) => {   // Psychological / Biological / Values; anything uncategorized keeps the old Traits row
      const byCat = {};
      for (const it of items) (byCat[catOf(it.id)] ||= []).push(it.text);
      for (const [cat, label] of Object.entries(TROW)) add(label, byCat[cat] || []);
      add("Traits", (byCat.null || []).concat(Object.entries(byCat).filter(([c]) => c !== "null" && !TROW[c]).flatMap(([, v]) => v)));
    };
    // Imitated traits (Mala, 2026-10-17: "imitated traits should be in the menu as well"). Taking one on is logged in
    // the open, so anyone's card shows it; copies carried in from earlier battles are only known to yourself.
    const tname = (id) => insight?.data?.traits?.[id]?.name || id;
    const imitated = (s.imitated || []).filter((e) => e.actor === t.id)
      .map((e) => ({ id: e.trait, text: `${tname(e.trait)} (imitated from ${s.actors?.[e.from]?.name || "someone"})` }));
    if (self) for (const id of s.imitation?.carried || []) if (!imitated.some((e) => e.id === id)) imitated.push({ id, text: `${tname(id)} (imitated, carried in)` });
    if (self) {
      // Your own traits read in the same rows as anyone else's (Mala, 2026-10-17: the self card was one flat list). The
      // self catalog's own ids map to the trait list where they can (proudSelf → proud); the rest are psychology unless
      // the catalog says otherwise.
      const T = insight?.data?.traits || {}, catalog = insight?.data?.self?.catalog || [];
      const selfCat = (tr) => tr.category || catalog.find((x) => x.id === tr.id)?.category || T[tr.id]?.category || T[String(tr.id).replace(/Self$/, "")]?.category || "psychology";
      const name = (tr) => T[tr.id]?.name || tr.name || tr.id;
      const known = self.filter((tr) => tr.known).map((tr) => ({ cat: selfCat(tr), text: `${name(tr)}${peeledTag(tr.id)}${tr.apparent ? "" : " (hidden from others)"}` }));
      const byCat = {};
      for (const it of [...known, ...imitated.map((e) => ({ cat: catOf(e.id) || "psychology", text: e.text }))]) (byCat[it.cat] ||= []).push(it.text);
      for (const [cat, label] of Object.entries(TROW)) add(label, byCat[cat] || []);
      add("Traits", Object.entries(byCat).filter(([c]) => !TROW[c]).flatMap(([, v]) => v));
      hidden = self.filter((tr) => !tr.known).length;
    } else if (deck) {
      const seer = insight?.seesSpirits ? insight.seesSpirits(me) : false;
      const visible = deck.cards.filter((c) => !c.spiritual || seer || open);   // a soul trait: a seer notices one, and a friend has told you (Gannet AP, 1a2bb7b1a75)
      const noticed = visible.filter((c) => know?.revealed?.includes(c.id) || (!know && c.open));
      const revealed = open ? visible.filter((c) => !c.deep || noticed.includes(c)) : noticed;
      hidden = visible.length - revealed.length;
      onlyDeep = hidden > 0 && visible.every((c) => c.deep || revealed.includes(c));
      for (const kind of Object.keys(KIND)) {
        if (kind === "trait") continue;
        add(KIND[kind], revealed.filter((c) => c.kind === kind).map((c) => {
          if (c.kind === "weakness" && c.channel) return `${c.text} (${content?.damageTypes?.[c.channel]?.name || c.channel})`;
          if (c.kind === "key") {   // Boss keys: live-or-not + lever, so the card reads as instructions
            const live = insight?.keyLive ? insight.keyLive(s, t.id, c) : true;
            return `${live ? "● LIVE" : "○ dormant"} — ${c.tell || c.text}${c.lever ? ` → ${c.lever}` : ""}`;
          }
          return c.text;
        }));
      }
      // WF1: what a found weakness does for your own hits, and only yours.
      if (viewer === "player" && me && me.side !== t.side && s.rules?.foundWeakness) add("Weak to", (insight?.foundWeaknesses?.(deck, know?.revealed, (id) => !t.traitsOff?.includes(id)) || []).map((ch) => `Your ${(content?.damageTypes?.[ch]?.name || ch).split("· ").pop()} hits do ×${s.rules.foundWeakness.mul}.`));
      // A trait they came by some other way than their own deck (a form, an event, a grant) is theirs too.
      const T = insight?.data?.traits || {}, inDeck = new Set(deck.cards.filter((c) => c.kind === "trait").map((c) => c.trait));
      const granted = open ? [...new Set((t.traits || []).map((x) => (typeof x === "string" ? x : x?.id)))].filter((id) => T[id] && !inDeck.has(id) && !imitated.some((e) => e.id === id)) : [];
      traitRows([...revealed.filter((c) => c.kind === "trait").map((c) => ({ id: c.trait, text: c.text + peeledTag(c.trait) })), ...granted.map((id) => ({ id, text: `${T[id].name}: ${T[id].text}${peeledTag(id)}` })), ...imitated]);
      const receipts=Object.entries(s.findings?.holders?.[viewer]||{}).filter(([id,r])=>r.method==="report"&&s.findings.facts[id]?.subject===t.id);
      if(receipts.length)add("Sources",[...new Set(receipts.map(([,r])=>`Reported by ${s.actors[r.via]?.name||r.via}`))]);
      const unlocks = [...new Set(noticed.flatMap((c) => c.unlocks || []))].map((a) => insight?.data?.actions?.[a]?.name || a);
      if (unlocks.length) add("You can", unlocks);
    }
    if (open) {
      const rows = techniques?.(t.id) || [];
      if (rows.length) sections.push({ label: "Techniques", items: [rows.map((r) => r.name).join(", ")], rows });
      if (t.companion?.key === "kaipo") sections.push(...kaipoSections(content?.rules?.companions?.kaipo, Object.values(t.worn || {}), s.kaipo?.fired));
      add("Carries", gear?.(t) || []);
    }
    // Marks other units hold on this one (claude-ai-insight-spec IN1): who, which harm, and whether it counts yet.
    add("Marked", Object.entries(t.insightMarks || {}).filter(([id]) => s.actors?.[id] && !s.actors[id].defeated && s.actors[id].side !== t.side).map(([id, m]) => {
      const by = s.actors[id], counts = by.ownerTurns >= m.from && t.ownerTurns > m.targetTurns;
      return `${by.name} will press ${content?.damageTypes?.[m.damageType]?.name || m.damageType} (×${m.multiplier}, one hit)${counts ? "" : ", from its next turn"}`;
    }));
    if (t.revealedIntent) add("Likely next", [t.revealedIntent]);
    if (t.order && s && s.round <= t.order.until) add("Under orders", [`${t.order.role[0].toUpperCase() + t.order.role.slice(1)}${t.order.focus && s.actors?.[t.order.focus] ? ` ▸ ${s.actors[t.order.focus].name}` : ""} (from ${s.actors?.[t.order.by]?.name || "the field"}, ${t.order.until - s.round + 1} rounds left)`]);

    if (open) { const at = (x) => (ORDER.includes(x.label) ? ORDER.indexOf(x.label) : ORDER.length); sections.sort((a, b) => at(a) - at(b)); }   // who they are first; what a fight adds comes after
    const side = me ? sideLabel(t, me.side, stance) : t.side;
    if (side === "neutral") add("Hostile toward", [(hostileSides || []).map(sideName).join(", ") || "no one"]);
    const hint = self ? (hidden > 0 ? `${hidden} thing${hidden === 1 ? "" : "s"} about yourself you don't know yet. Observe Self to learn more.` : "You know yourself.") : open ? (onlyDeep ? "There is more to them than looking will show." : "") : deck && hidden > 0 ? `${hidden} thing${hidden === 1 ? "" : "s"} you haven't noticed yet${know?.progress ? ` · ${know.progress} insight carried over` : ""}. ${onlyDeep ? "There is more here than looking will show." : "Observe to learn more."}`
      : deck ? "You've noticed everything there is to notice." : "";
    // Structured public vitals for the unit window's bars. Everything here is already public above.
    const vitalsData = { lf: t.lf, maxLF: capLF(s, t), pf: t.pf ?? null, maxPF: t.maxPF ?? null,
      ultimate: t.ultimateCharge != null && t.id !== viewer && t.side !== "bystander" ? Math.round(t.ultimateCharge) : null };
    return { title: t.name, subtitle: side, sections, hidden: open ? 0 : hidden, hint, ...(open ? { open } : {}),
      id: t.id, statuses: statusRows, otherConditions: otherConds, vitals: vitalsData, defeated: !!t.defeated, intent: t.revealedIntent || (self && t.controller !== "ai" || open && t.controller === "player" ? "Yours to decide." : open ? "Theirs to decide, on their turn." : null), noticed: deck ? deck.cards.length - hidden : 0, hasDeck: !!deck };
  }

  const LOOKS = 16;   // seatings compared, to tell what is always theirs (1.6 ms each)
  // The Camp's sheet. They are seated in a battle nobody plays, so their life, techniques and gear come from the same place as in
  // a real one. A battle also deals each character a few traits that day; `fixedIdentity` seats them with only their own.
  function campCard(E, id, { content, insight, wild = null, items = null, ...opts } = {}) {
    const ch = content?.characters?.[id];
    if (!ch) {
      const w = wild?.[id], c = content?.rules?.companions?.[id], cname = (x) => content?.concepts?.[x]?.name || x;
      if (w) return { title: w.name, subtitle: "at home", camp: true, open: true, id, statuses: [], otherConditions: [], hidden: 0, hint: "", vitals: {}, sections: wildCard({}, { kind: id, lf: null }, wild, content).sections.filter((x) => x.label === "What it is") };
      return c ? { title: c.name, subtitle: "ally", camp: true, open: true, id, statuses: [], otherConditions: [], hidden: 0, hint: "", vitals: { lf: c.lf, maxLF: c.lf }, sections: [c.primary, c.secondary].some(Boolean) ? [{ label: "Concepts", items: [[c.primary, c.secondary].filter(Boolean).map(cname).join(", ")] }] : id === "kaipo" ? [{ label: "At your side", items: ["Rest near him and he curls up beside you."] }, ...kaipoSections(c, c.worn || [])] : [] } : null;
    }
    const own = [...new Set([...(insight?.data?.profiles?.[id]?.traits || []), ...(ch.traits || [])])];
    const seat = (seed) => E.create({ encounter: "firstWall", seed, startingActor: "player", arenaData: { name: "The Camp", map: Array(7).fill("..........."), objects: [] },
      participants: [{ id: "player", character: "warden", side: "player", at: [1, 3] }, { id: "ally", character: id, side: "player", at: [3, 3], fixedIdentity: true, traits: own }, { id: "foe", character: "soldier", side: "enemy", at: [9, 3] }] });
    const s = seat(1), card = knownCard(s, "ally", { ...opts, ...kitOf(E, s, content, items), viewer: "player", content, insight, stance: "ally" });
    // A few come with a third concept in place of the second, battle by battle: both are theirs, and what only some battles see says
    // so. A technique from outside their own concepts is that day's gift, like a dealt trait, and is not listed.
    const looks = Array.from({ length: LOOKS }, (_, i) => kitOf(E, seat(i + 1), content, items).techniques("ally")), all = [...new Map(looks.flat().map((r) => [r.id, r])).values()];
    const always = (r) => looks.every((d) => d.some((x) => x.id === r.id)), theirs = (r) => (content.abilities[r.id]?.concepts || []).some((c) => [ch.primary, ch.secondary, ...(ch.reserve || []), ...(ch.conceptPool || []), s.actors.ally.primary, s.actors.ally.secondary, ...s.actors.ally.reserve].includes(c));
    const mine = card.sections.find((x) => x.rows), gift = all.some((r) => !always(r) && !theirs(r));
    if (mine) mine.rows = all.filter((r) => always(r) || theirs(r)).map((r) => (always(r) ? r : { ...r, facts: `${r.facts} · in some battles` }));
    card.sections = card.sections.filter((x) => x.label !== "Persuasion");   // talk odds are for a battle, and nobody's bond is ever read off a number here
    const hint = own.length ? "A battle can bring out a few more traits than these." : "No trait is always with them. Each battle brings out a few.";
    return { ...card, camp: true, hint: [card.hint, hint, gift ? "Some battles also lend them a technique that is not theirs to keep." : null].filter(Boolean).join(" "), vitals: { ...card.vitals, ultimate: null }, statuses: [], otherConditions: [] };
  }

  // The unit window (Mala, 2026-10-10): click a unit to keep what you know about it on screen. It shows exactly what
  // knownCard returns and nothing else: an unobserved trait is a locked row with a count, never its text. The Intent
  // row is always present so a later enemy-intent display has a home; until something reveals intent it says so.
  function windowHtml(card, esc = (x) => String(x)) {
    if (!card) return "";
    const v = card.vitals || {}, pct = (n, d) => Math.max(0, Math.min(100, d ? Math.round(100 * n / d) : 0));
    const bar = (label, cls, n, d) => d ? `<div class="cc-ui-bar"><span class="cc-ui-lbl">${label}</span><span class="cc-ui-track"><i class="${cls}" style="width:${pct(n, d)}%"></i></span><span class="cc-ui-num">${esc(n)}/${esc(d)}</span></div>` : "";
    // Public statuses have their own rows; retain forms and other conditions without repeating the bars.
    const sections = card.sections.map((sec) => sec.label === "Condition" ? { label: "Condition", items: (card.otherConditions || []) } : sec)
      .filter((sec) => sec.label !== "Likely next" && sec.items.length && !(card.camp && sec.label === "Condition"));
    const locked = card.hidden > 0 ? `<div class="cc-ui-sec cc-ui-locked"><span class="cc-ui-label">Not yet noticed</span><div class="cc-ui-locks">${
      Array.from({ length: Math.min(card.hidden, 6) }, () => `<span class="cc-ui-lock" aria-hidden="true">?</span>`).join("")}${
      card.hidden > 6 ? `<span class="cc-ui-more">+${card.hidden - 6}</span>` : ""}</div><div class="cc-ui-hint">${esc(card.hint)}</div></div>`
      : card.hasDeck && card.hint ? `<div class="cc-ui-sec"><div class="cc-ui-hint">${esc(card.hint)}</div></div>` : "";
    return `<header class="cc-ui-head"><div><h3>${esc(card.title)}</h3><span class="cc-ui-side cc-ui-${esc(card.subtitle)}">${esc(card.subtitle)}${card.defeated ? " · defeated" : ""}</span></div>` + (card.camp ? "" :
      `<button type="button" class="cc-ui-close" data-unitinfo-close aria-label="Close unit window" title="Close (Esc)">×</button>`) + `</header>` +
      `<div class="cc-ui-vitals">${bar("LF", "lf", v.lf, v.maxLF)}${bar("ΦF", "pf", v.pf, v.maxPF)}${v.ultimate != null ? bar("ULT", "ult", v.ultimate, 100) : ""}</div>` +
      Status.html(card.statuses, esc, card.id) +
      (card.camp ? "" : `<div class="cc-ui-sec cc-ui-intent"><span class="cc-ui-label">Intent</span><div>${card.intent ? esc(card.intent) : `<span class="cc-ui-unknown">Not known. Observe or read a tell to learn what it will do.</span>`}</div></div>`) +
      sections.map((sec) => `<div class="cc-ui-sec"><span class="cc-ui-label">${esc(sec.label)}</span>${sec.rows ? sec.rows.map((r) => techRow(r, esc)).join("") : sec.items.map((i) => `<div>${esc(i)}</div>`).join("")}</div>`).join("") +
      locked;
  }

  // One technique: its name and price, and what it does when opened, in the words your own command panel uses.
  const techRow = (r, esc) => `<details class="cc-ui-tech" data-tech="${esc(r.id)}"><summary><b>${esc(r.name)}</b><span>${esc(r.price)}</span></summary><p>${esc(r.text)}</p><p class="cc-ui-hint">${esc(r.facts)}</p></details>`;

  function html(card, esc = (x) => String(x)) {
    if (!card) return "";
    // A friend's tip stays short: names here, and the whole sheet a click away.
    if (card.open) { const brief = new Set(["Condition", "Concepts", "Techniques", ...Object.values(TROW), "Traits", "Marked", "Likely next", "Under orders"]), traits = new Set([...Object.values(TROW), "Traits"]);
      card = { ...card, hint: "Click them for their whole sheet.", sections: card.sections.filter((x) => brief.has(x.label)).map((x) => (traits.has(x.label) ? { ...x, items: [x.items.map((i) => i.split(":")[0]).join(", ")] } : x)) }; }
    return `<div class="cc-hovercard"><b>${esc(card.title)}</b> <span class="cc-muted">· ${esc(card.subtitle)}</span>` +
      card.sections.map((sec) => `<div class="cc-hc-sec"><span class="cc-hc-label">${esc(sec.label)}</span>${sec.items.map((i) => `<div>${esc(i)}</div>`).join("")}</div>`).join("") +
      (card.hint ? `<div class="cc-muted cc-hc-hint">${esc(card.hint)}</div>` : "") + `</div>`;
  }

  return { knownCard, html, windowHtml, friend, kitOf, campCard };
});
