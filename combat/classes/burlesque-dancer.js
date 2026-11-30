"use strict";
// Burlesque Dancer SA4c part 1 (claude-twice-stated-applied-spec; R-20261129-12, -13, -14): Tension + Glamour kit,
// Stage Presence and Encore Call. The Clown graduate (classes/clown.js) is the pattern.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatBurlesqueDancer = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const TEN = "tension", GLAM = "glamour", LYR = "lyricism";
  const PAIR = [TEN, GLAM], BLEND = [TEN, LYR];
  const SIGHT = 6, SPOT_TAX = 4, TEASE_TAX = 3, SMIZE_WARD = 2, FAN_POT = 6, FAN_LEN = 3;
  const STOP_STUN = 30, STOP_BOSS = 15, TORCH_POT = 6, STAGE_AP = 20, ENCORE_MOVE = 1;
  const live = (u) => !!u && !u.defeated && !u.notArrived && !u.escaped && !u.status?.foldedAway;
  const pair = (a) => !!a && a.primary === TEN && a.secondary === GLAM;
  const blend = (a) => !!a && a.primary === TEN && a.secondary === LYR;
  const isDancer = (a) => !!a && (a.character === "burlesque_dancer" || pair(a) || blend(a));
  const dist = (s, x1, y1, x2, y2, H) => (H?.dist ? H.dist(s, x1, y1, x2, y2) : Math.max(Math.abs(x1 - x2), Math.abs(y1 - y2)));
  const occupant = (s, tx, ty) => Object.values(s.actors || {}).find((u) => live(u) && u.x === tx && u.y === ty) || null;
  const sees = (s, u, d, H) => typeof H?.hasSight !== "function" || H.hasSight(s, u.x, u.y, d.x, d.y);
  // Every living hostile within 6 that can see her (the audience of Tease, Showstopper and Torch Song).
  const audience = (s, d, H) => Object.values(s.actors || {}).filter((u) => live(u) && u.side !== d.side && dist(s, d.x, d.y, u.x, u.y, H) <= SIGHT && sees(s, u, d, H));
  const def = (name, concepts, tier, range, more) => ({
    name, concepts, tier, range, cost: more.cost ?? 4, potency: more.potency ?? 0, channel: more.channel ?? null,
    delivery: more.delivery || "signal", target: more.target || "enemy", area: more.area || { shape: "single" },
    effect: more.effect || "classEffect", classKind: "dancer", effectCategory: more.effectCategory || "conditional",
    actionCost: more.actionCost ?? (tier === "ultimate" ? 50 : tier === "refined" ? 35 : 25),
    phiForceCost: more.cost ?? 4, timing: more.timing || "immediate", expiry: more.expiry || "Instant.",
    dependencies: ["classes/burlesque-dancer.js"], pairOnly: true, pairs: more.pairs || [PAIR], ...more
  });
  const abilities = {
    spotlight: def("Spotlight", [TEN], "basic", SIGHT, {
      cost: 4, pairs: [PAIR, BLEND], freeFirst: "turn", freeFirstFor: ["burlesque_dancer"],
      prerequisites: "Tension + Glamour or Tension + Lyricism equipped.",
      reveal: "One enemy that can see her within 6 is Spotlit: its next technique on its own turn costs +4 ΦF unless it is aimed at her.",
      mechanism: "Pull one enemy's gaze: until the end of its next turn, a technique it casts on its own turn that is not aimed at her costs +4 ΦF. Its next cast spends the Spotlight either way, and she gains 1 Inspiration.",
      potencyDefinition: "No damage. +4 ΦF on the Spotlit enemy's next own-turn technique unless it targets her; the Spotlight ends at that cast. Answers, face-down sets and the ordinary Strike are untaxed and spend nothing.",
      targetRule: "One visible hostile within 6 that has line of sight to her.",
      price: "4 ΦF, 25 AP; her first Spotlight on her own turn each round is free.",
      counter: "Break line of sight before she casts, or aim the next technique at her.",
      teaches: "Attention is a price: look at her, or pay to look away.",
      newEffect: "status.spotlit: +4 ΦF tax until the next cast; 1 Inspiration when spent"
    }),
    tease: def("Tease", [TEN], "refined", 0, {
      cost: 5, target: "self", delivery: "field", area: { shape: "radius", radius: SIGHT }, pairs: [PAIR, BLEND],
      prerequisites: "Tension + Glamour or Tension + Lyricism equipped.",
      reveal: "Every enemy within 6 that can see her pays +3 ΦF on its next technique on its own turn, once.",
      mechanism: "A promise the room cannot stop watching: every enemy within 6 that can see her is Teased until the end of its next turn; its next technique on its own turn costs +3 ΦF, then the Tease is spent.",
      potencyDefinition: "No damage. +3 ΦF on each Teased enemy's next technique.",
      targetRule: "Self; every hostile within 6 with line of sight to her.",
      price: "5 ΦF, 35 AP.",
      counter: "Stand where you cannot see her (behind walls or smoke) or beyond 6 when she casts it.",
      teaches: "A whole room can be taxed for looking.",
      newEffect: "status.teased: +3 ΦF on the next technique"
    }),
    smize: def("Smize", [GLAM], "basic", 0, {
      cost: 3, target: "self", delivery: "self", effect: "barrier", protection: SMIZE_WARD, duration: 1, wardLabel: "Smize",
      reactive: true, prerequisites: "Tension + Glamour equipped.",
      reveal: "A 2-protection ward until her next turn; as an answer to a ranged shot it also Spotlights the shooter.",
      mechanism: "Become the center of attention: a ward of 2 protection until her next turn. Cast as an answer to a ranged hit of 2+ tiles at her, it catches what a rushed answer catches, and the shooter is Spotlit.",
      potencyDefinition: "Ward: 2 protection until her next turn (an answer in the moment catches half, prepared catches all). Answering also Spotlights the shooter.",
      targetRule: "Self.",
      price: "3 ΦF, 25 AP; as an answer, the round's reaction too.",
      counter: "Hit her up close (no answer to a contact swing), or make the shot not worth the Spotlight.",
      teaches: "A smile can be a shield, and the shield looks back.",
      newEffect: "self ward 2; reactive answer that Spotlights the attacker"
    }),
    fanDance: def("Fan Dance", [GLAM], "refined", FAN_LEN, {
      cost: 6, potency: FAN_POT, channel: "rubedo", damageType: "rubedo", effect: "damage", delivery: "line",
      area: { shape: "line", length: FAN_LEN }, knockback: 1, prerequisites: "Tension + Glamour equipped.",
      reveal: "6 rubedo to every enemy in a line of 3, Pushed 1. With 1 Inspiration, everyone it hits is Spotlit too.",
      mechanism: "A wave of fans: enemies in a line of 3 take 6 and are Pushed 1. If she holds Inspiration, she spends 1 and every enemy the fans hit is Spotlit.",
      potencyDefinition: "6 rubedo, line 3, Push 1; 1 Inspiration (spent on the cast) Spotlights every enemy hit.",
      targetRule: "Hostiles in a line of 3 from her.",
      price: "6 ΦF, 35 AP; 1 Inspiration when she holds one.",
      counter: "Do not line up; drain her Inspiration.",
      teaches: "The fans that hit you are also the fans that make you look.",
      newEffect: "line damage + push; Inspiration spend: Spotlight on every enemy hit"
    }),
    showstopper: def("Showstopper", [TEN, GLAM], "ultimate", 0, {
      cost: 16, target: "self", delivery: "field", area: { shape: "radius", radius: SIGHT }, merge: true, channel: "rubedo",
      timing: "announced", announce: "Watch THIS.", prerequisites: "Tension AND Glamour equipped.",
      reveal: "Every enemy within 6 that can see her loses 30 AP (bosses 15); she Conceals.",
      mechanism: "Merge: the held breath of the room breaks all at once into the reveal.",
      potencyDefinition: "No damage. Every enemy within 6 that can see her is Stunned for 30 AP (a boss for 15). She Conceals through her next turn.",
      targetRule: "Self; every hostile within 6 with line of sight to her.",
      price: "16 ΦF, 50 AP; announce it and accept the response window.",
      counter: "Be out of her sight or beyond 6 when the bar fills; smoke the stage.",
      teaches: "Attention is a resource, and she spends all of it at once.",
      newEffect: "classEffect: dancerShowstopper"
    }),
    torchSong: def("Torch Song", [TEN, LYR], "ultimate", 0, {
      cost: 16, potency: TORCH_POT, target: "self", delivery: "field", area: { shape: "radius", radius: SIGHT }, merge: true,
      channel: "rubedo", damageType: "rubedo", pairs: [BLEND],
      timing: "announced", announce: "Lights down. One more song.", prerequisites: "Tension AND Lyricism equipped.",
      reveal: "Every enemy within 6 that can see her takes 6 rubedo and is Spotlit.",
      mechanism: "Wheelhouse merge: Lyricism slows the number down; Tension holds every eye on it.",
      potencyDefinition: "6 rubedo to every enemy within 6 that can see her, and each is Spotlit (+4 ΦF unless its next technique is aimed at her).",
      targetRule: "Self; every hostile within 6 with line of sight to her.",
      price: "16 ΦF, 50 AP; announce it and accept the response window.",
      counter: "Be out of her sight when the bar fills.",
      teaches: "A slow song is a trap: everyone who listens owes her a look.",
      newEffect: "classEffect: dancerTorchSong"
    })
  };

  const active = (st, u) => !!st && st.expiresAt > (u.ownerTurns || 0);
  function spotlight(s, d, u, H, why) {
    if (!live(u) || u.side === d.side) return;
    u.status.spotlit = { label: "Spotlit", by: d.id, expiresAt: (u.ownerTurns || 0) + 2 };
    H?.log?.(s, { kind: "status", actor: d.id, target: u.id, text: `${u.name} is Spotlit by ${d.name}: its next technique costs +${SPOT_TAX} ΦF unless it is aimed at her.`, why: [why || "Spotlight: until the end of its next turn; its next cast spends it."] });
  }
  // The tax, at manifest time (previews too, so the AI prices it). options.target is the aim tile.
  function price(s, a, abilityId, m, options) {
    if (!a || !m || abilityId === "move" || abilityId === "strike") return;
    if (s.order?.[s.turnIndex] !== a.id || s.phase === "response" || options?.faceDown) return;   // own-turn casts only: an answer in someone else's turn pays no tax and spends nothing (commit() runs for own-turn casts)   // the ordinary Strike is not a technique: it pays no tax and spends nothing
    const sp = a.status?.spotlit, by = sp && s.actors?.[sp.by];
    if (active(sp, a) && live(by) && by.side !== a.side) {
      const aim = options?.target, atHer = Array.isArray(aim) && aim[0] === by.x && aim[1] === by.y;
      if (!atHer) { m.cost = (m.cost || 0) + SPOT_TAX; m.spotlightTax = by.id; (m.notes ||= []).push(`Spotlit by ${by.name}: +${SPOT_TAX} ΦF unless aimed at her.`); }
      m.spotlightBy = by.id;
    }
    if (active(a.status?.teased, a)) { m.cost = (m.cost || 0) + TEASE_TAX; m.teased = true; (m.notes ||= []).push(`Teased: +${TEASE_TAX} ΦF, once.`); }
    if (abilityId === "fanDance" && isDancer(a) && (a.inspiration || 0) >= 1) { m.fanSpotlight = true; (m.notes ||= []).push("Inspiration: every enemy the fans hit is Spotlit (1 Inspiration on the cast)."); }
  }
  // At commit (never a preview): the Spotlight and the Tease are spent; a spent Spotlight is the Dancer's Inspiration.
  function commit(s, a, m, H) {
    if (!a || !m || s.preview) return;
    if (m.spotlightBy && a.status?.spotlit) {
      const d = s.actors[m.spotlightBy]; delete a.status.spotlit;
      if (d && !d.defeated) H?.inspire?.(s, d, 1, m.spotlightTax ? `${a.name} paid to look away.` : `${a.name} looked right at her.`);
      H?.log?.(s, { kind: "effect", actor: a.id, target: d?.id, text: m.spotlightTax ? `${a.name} pays ${SPOT_TAX} ΦF to look away from ${d?.name}; the Spotlight is spent.` : `${a.name} plays to ${d?.name}'s Spotlight; it is spent.`, why: ["Spotlight: the next cast spends it either way; the Dancer gains 1 Inspiration."] });
    }
    if (m.teased && a.status?.teased) delete a.status.teased;
    if ((m.ability || m.id) === "fanDance" && m.fanSpotlight && isDancer(a)) H?.spendInspiration?.(s, a, 1, "perform");
  }
  function beforeAbility(s, a, m) {
    const id = m.id || m.ability;
    if (!abilities[id]) return null;
    if (id === "torchSong") return blend(a) ? null : "Equip Tension and Lyricism for Torch Song.";
    if (id === "spotlight" || id === "tease") return pair(a) || blend(a) ? null : "Equip Tension with Glamour or Lyricism for this technique.";
    return pair(a) ? null : "Equip Tension and Glamour for this technique.";
  }
  function target(s, a, m, tx, ty, H) {
    const id = m.ability || m.id;
    if (id === "spotlight") {
      if (!pair(a) && !blend(a)) return { ok: false, error: "Equip Tension with Glamour or Lyricism for this technique." };
      const t = occupant(s, tx, ty);
      if (!t || t.side === a.side) return { ok: false, error: "Spotlight an enemy that can see you." };
      if (dist(s, a.x, a.y, t.x, t.y, H) > SIGHT) return { ok: false, error: `Spotlight reaches ${SIGHT} tiles.` };
      if (!sees(s, t, a, H)) return { ok: false, error: "It cannot see you: no gaze to hold." };
      return { ok: true, tiles: [[tx, ty]], targets: [t.id] };
    }
    if (id === "tease" || id === "showstopper" || id === "torchSong") {
      const why = beforeAbility(s, a, m); if (why) return { ok: false, error: why };
      return { ok: true, tiles: [[a.x, a.y]], targets: [a.id] };
    }
    return null;
  }
  function resolve(s, a, inst, H) {
    const id = inst.ability || inst.id;
    if (id === "spotlight") {
      const t = s.actors[(inst.targets || [])[0]];
      if (!live(t) || t.side === a.side) { H.log(s, { kind: "miss", actor: a.id, text: `${a.name}'s Spotlight finds no one to hold.` }); return true; }
      spotlight(s, a, t, H);
      return true;
    }
    if (id === "tease") {
      const room = audience(s, a, H);
      for (const u of room) u.status.teased = { label: "Teased", by: a.id, expiresAt: (u.ownerTurns || 0) + 2 };
      H.log(s, { kind: "effect", actor: a.id, text: room.length ? `${a.name} teases the room: ${room.map((u) => u.name).join(", ")} pay +${TEASE_TAX} ΦF on their next technique.` : `${a.name} teases an empty room.`, why: ["Tease: every enemy within 6 that can see her, once, until the end of its next turn."] });
      return true;
    }
    if (id === "showstopper") {
      for (const u of audience(s, a, H)) H.addStun(s, a, u, u.boss ? STOP_BOSS : STOP_STUN);
      a.status.concealed = { until: (a.ownerTurns || 0) + 1 };
      H.log(s, { kind: "effect", actor: a.id, text: `${a.name} stops the show: every eye on her loses its breath, and she is gone.`, why: [`Showstopper: ${STOP_STUN} AP of stun to every enemy within 6 that can see her (a boss ${STOP_BOSS}); she Conceals through her next turn.`] });
      return true;
    }
    if (id === "torchSong") {
      for (const u of audience(s, a, H)) {
        H.hit(s, a, u, inst, TORCH_POT, [`Torch Song: ${TORCH_POT}.`], { label: "Torch Song", damageType: "rubedo" });
        if (live(u)) spotlight(s, a, u, H, "Torch Song: everyone who listened is Spotlit.");
      }
      return true;
    }
    return false;
  }
  function afterHit(s, src, tgt, inst, dealt, H) {
    if (s.preview || !src || !tgt) return;
    if ((inst?.ability) === "fanDance" && inst.fanSpotlight && isDancer(src)) spotlight(s, src, tgt, H, "Fan Dance with Inspiration: everyone the fans hit is Spotlit.");
  }
  // A Smize answer (window.js) Spotlights the shooter.
  function smizeAnswer(s, d, atk, H) {
    if (!isDancer(d) || !live(atk) || atk.side === d.side) return;
    spotlight(s, d, atk, H, "Smize answered the shot: the shooter is Spotlit.");
  }
  // Stage Presence (ClassRuntime.turnBudget, after the refill, before the beat split): 20 AP once per enemy per round.
  function stagePresence(s, u, H) {
    if (!live(u)) return;
    for (const d of Object.values(s.actors || {})) {
      if (!live(d) || d.side === u.side || !isDancer(d) || dist(s, d.x, d.y, u.x, u.y, H) > 1) continue;
      const seen = (u.stagePresence ||= {});
      if (seen[d.id] === s.round) continue;
      seen[d.id] = s.round;
      const lost = Math.min(u.tempo || 0, STAGE_AP); u.tempo -= lost;
      H?.log?.(s, { kind: "tempo", actor: u.id, target: d.id, text: `${u.name} starts beside ${d.name} and loses ${lost} AP to her stage presence.`, why: [`Stage Presence: an enemy that starts its turn adjacent to her loses ${STAGE_AP} AP, once per enemy per round.`] });
    }
  }
  // Encore Call (window.js, a dodge that leaves the attack's reach): +1 move on her next turn, its own status.
  function encore(s, d, atk, H) {
    if (s.preview || !isDancer(d) || !atk || atk.side === d.side) return;
    d.status.encore = { label: "Encore", amount: ENCORE_MOVE, expiresAt: (d.ownerTurns || 0) + 2 };
    H?.log?.(s, { kind: "effect", actor: d.id, target: atk.id, text: `${atk.name} misses ${d.name}: she takes the encore, +${ENCORE_MOVE} move on her next turn.`, why: ["Encore Call: an enemy's attack she dodges out of gives +1 movement on her next turn."] });
  }
  const encoreMove = (a) => (active(a?.status?.encore, a) ? a.status.encore.amount : 0);
  function aiValue(s, a, cand, H) {
    const id = cand.ability;
    if (!abilities[id] || id === "fanDance" || id === "smize") return null;
    if (id === "spotlight") { const t = cand.target && occupant(s, cand.target[0], cand.target[1]); return t && !t.status?.spotlit ? 6 : 0; }
    if (id === "tease") { const n = audience(s, a, H).filter((u) => !u.status?.teased).length; return n >= 2 ? 7 : n ? 3 : 0; }
    if (id === "showstopper") { const n = audience(s, a, H).length; return n >= 2 ? 14 : n ? 6 : 0; }
    if (id === "torchSong") { const n = audience(s, a, H).length; return n >= 2 ? 12 : n ? 5 : 0; }
    return null;
  }
  return { abilities, PAIR, BLEND, isDancer, pair, blend, audience, spotlight, price, commit, beforeAbility, target, resolve, afterHit, smizeAnswer, stagePresence, encore, encoreMove, aiValue };
});
