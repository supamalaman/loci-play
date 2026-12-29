"use strict";
// Concept Combat effect sprites. Presentation only: assigns the imported magic-effect art
// (sprites/fx, sliced by tools/import-magic-fx.py) to concepts, and turns the effect player's
// drawing ops into sprite draws. It adds no rule and no tile the ops did not already name.
// The art is glow on transparency: draw it with additive blending.
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.ConceptCombatFXSprites = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const PHASES = { cast: 3, projectile: 4, impact: 3, linger: 3 };
  const ELEMENTS = ["fire", "earth", "nature", "shadow", "ice", "poison", "water", "air", "holy", "arcane", "electric", "blood"];
  const UTILITY = { buff: 4, shield: 4, teleport: 4, summon: 3, debuff: 4 };
  const STATUS = ["stun", "sleep", "doom", "bleed", "burn", "regrow", "confuse", "poison"];
  // The element is the picture of how the concept acts, not a damage type.
  const CONCEPT_ELEMENT = {
    barrier: "earth", berm: "earth", inertia: "earth", gradingDrainage: "earth", interposition: "earth", load_distribution: "earth", settlement: "earth", stoicism: "earth",   // Greek Hero GH1: unmoved stone, the citadel holds (mirrors barrier and berm)
    elasticity: "air", tension: "air", leverage: "air", lyricism: "air", folding: "air", ma: "air",   // Ma (five concepts M1): empty space; assigned at the 1.3.564 merge (Bitt IN)
    selectivity: "ice", preservation: "ice", restraint: "ice", fault_tolerance: "ice", constraint: "ice",
    cybernetic_ecology: "nature",   // the Agent Swarm's living circuit (2026-10-13)
    sightline: "holy", focus: "holy", legitimacy: "holy", complementarity: "holy", delegation: "holy", harmony: "holy", cooperative_principle: "holy", charity: "holy",   // Cooperative Principle (five concepts P1/P2): working together, like Harmony; assigned at the 1.3.565 merge (Stanchion IN)
    threshold: "electric", resonance: "electric", timing: "electric", pipeline: "electric", hardware: "electric", mise_en_place: "electric", enhancement: "electric",
    adaptation: "water", swale: "water", plasticity: "water", periodicity: "water",
    deception: "shadow", reversal: "shadow", stealth: "shadow", mesmerism: "shadow", paradox: "shadow", augury: "shadow",   // Mesmerism (Cure S2): a hidden order left without the subject's memory, beside Deception, which enhances it. Paradox FR1a: with its kin (builder's call; disclosed in the shelf NOTE)
    substitution: "arcane", pathway: "arcane", section: "arcane", collage: "arcane", indexing: "arcane", homology: "arcane", adjacency: "arcane", inference: "arcane", software: "arcane", retrieval: "arcane", imagination: "arcane", longtermism: "arcane",
    boundary: "fire", strategic_commitment: "fire", antifragility: "fire", hospitality: "fire",   // the Hot Pot Berserker: the boiling pot and the hearth (2026-10-25)
    diffusion: "poison", obsolescence: "poison", disinhibition: "poison",   // Disinhibition (Cure S2): dissolves a unit's restraints layer by layer, like an intoxicant
    compound_interest: "nature", pruning: "nature", succession: "nature", traditional_medicine: "nature", herbal_medicine: "nature",
    reciprocal_obligation: "blood", dependency: "blood", extraction: "blood", credit: "blood",   // Credit (five concepts K1): a debt, like Reciprocal Obligation; assigned at the 1.3.564 merge (Bitt IN)
  };
  const CHANNEL_ELEMENT = { nigredo: "earth", albedo: "holy", citrinitas: "poison", rubedo: "blood" };
  // Effects that are not harm get a utility set in place of the concept's element.
  const EFFECT_UTILITY = { heal: "buff", mend: "buff", buff: "buff", guard: "shield", ward: "shield", shield: "shield", teleport: "teleport", blink: "teleport", summon: "summon", debuff: "debuff", weaken: "debuff", slow: "debuff" };

  // A technique with art of its own (one frame each) in place of its concept's element set. Breadfruit Hurl: the
  // flying fruit and its burst, from the ʻulu sheet (sprites/fx/ulu/). A phased signature lists its frames instead:
  // Smite flies its four and lands its three (loop 1a1a05036e8), pointed at the tracked Solfeggio
  // frames (re-cut: byte-identical to the first cut's smite/ copies, which never landed).
  const SIGNATURE = { uluHurl: { projectile: "fx/ulu/projectile", impact: "fx/ulu/hit" },
    smite: { projectile: ["fx/solfeggio/smite-1", "fx/solfeggio/smite-2", "fx/solfeggio/smite-3", "fx/solfeggio/smite-4"],
      impact: ["fx/solfeggio/smite-5", "fx/solfeggio/smite-6", "fx/solfeggio/smite-7"] } };
  // Each musical cut contains Warden and the notes. These are sole midpoints and standing body heights
  // in source pixels, so the feet and body scale stay planted while the glow grows.
  const WARDEN_FREESTYLE = [
    { name: "warden-musical-1", footX: 66, footY: 176, bodyHeight: 173 },
    { name: "warden-musical-2", footX: 91, footY: 191, bodyHeight: 158 },
    { name: "warden-musical-3", footX: 112, footY: 230, bodyHeight: 173 },
    { name: "warden-musical-4", footX: 147, footY: 287, bodyHeight: 169 },
    { name: "warden-musical-5", footX: 201, footY: 305, bodyHeight: 175 },
  ];
  const FREESTYLE_BEATS = [[.10, 0], [.22, 1], [.53, 2], [.66, 3], [.81, 4], [.89, 3], [.96, 2], [1, 1]];
  function bodyCastFor(ability, actor) {
    return ability === "freestyle" && actor?.character === "warden" && !actor.form && !actor.soulOf ? "wardenFreestyle" : null;
  }
  function bodyCastFrame(cast) {
    if (cast?.id !== "wardenFreestyle" || !(cast.p >= 0 && cast.p < 1)) return null;
    const beat = FREESTYLE_BEATS.find(([until]) => cast.p < until);
    return WARDEN_FREESTYLE[beat[1]];
  }

  // Technique pictures (sprites/fx/spells/, 40 strips imported and unused until 2026-10-11). A technique's strip is
  // chosen by what it does (its shape) and its concept's element, so every technique gets one without a hand-made
  // list. The pictures are illustration only: the name on a strip's file is not the technique's name.
  const STRIP_SHAPES = {
    shield: { ice: "cat-hail-wave", water: "ice-wall", fire: "flame-wall", arcane: "arcane-shield", holy: "arcane-shield", shadow: "arcane-shield", "*": "barrier" },
    heal:   { nature: "healing-blossom", poison: "purify", water: "purify", "*": "healing-light" },
    move:   { shadow: "vanish", "*": "teleport" },
    trick:  { "*": "illusion" },
    bolt:   { fire: "cat-fire-fireball", ice: "cat-hail-shards", water: "ice-spear", shadow: "shadow-bolt", poison: "poison-bolt", electric: "lightning-bolt", nature: "vine-whip", earth: "telekinetic-slam", holy: "smite", blood: "corrupting-touch", "*": "magic-missile" },
    touch:  { electric: "electric-surge", nature: "thorns", earth: "telekinetic-slam", holy: "smite", "*": "corrupting-touch" },
    nova:   { fire: "cat-fire-burst", ice: "cat-hail-burst", water: "frost-nova", earth: "cat-quake-burst", holy: "radiant-nova", arcane: "mana-burst", poison: "disease-burst", blood: "disease-burst", nature: "thorns", shadow: "darkness-field", "*": "thunderclap" },
    field:  { fire: "cat-fire-wall", ice: "cat-hail-shower", water: "blizzard", electric: "storm-field", air: "storm-field", poison: "toxic-cloud", shadow: "darkness-field", nature: "entangling-roots", earth: "cat-quake-eruption", holy: "radiant-nova", blood: "acid-splash", "*": "arcane-blast" },
    chain:  { "*": "chain-lightning" },
    // Everything else (terrain work, information, laws, performances): a picture only where one fits. A third of all
    // techniques land here, and one stock "mana burst" on all of them would say nothing.
    other:  { nature: "seed-bomb", shadow: "darkness-field", fire: "cat-fire-pillar1", ice: "cat-hail-cloud", earth: "cat-quake-mounds" },
  };
  const SHIELD_EFFECTS = ["barrier", "guard", "parry", "membrane", "anchor", "immovable", "ward", "shield", "berm", "bermRing", "fence", "checkDam", "archivistWard", "archivistShelter", "imaginedShelter"];
  const HEAL_EFFECTS = ["heal", "mend", "archivistHeal", "craftCare", "oldGrowth", "nurseLog", "rainGarden"];
  function stripShape(def) {
    const d = def || {}, kind = d.classKind || "";
    if (SHIELD_EFFECTS.includes(d.effect) || /^(guard|shield|cushion|share)/.test(kind) || typeof d.protection === "number") return "shield";
    if (HEAL_EFFECTS.includes(d.effect) || /^(rescue)/.test(kind)) return "heal";
    if (/teleport|relocate|departure/.test(kind) || d.effect === "teleport") return "move";
    if (d.delivery === "signal" || ["mimic", "ambush"].includes(d.effect)) return "trick";
    if ((d.potency || 0) > 0) {
      if (d.delivery === "routed") return "chain";
      if (d.delivery === "contact") return "touch";
      if (d.target === "self" || d.area?.shape === "radius" || d.area?.shape === "ring") return "nova";
      if (d.delivery === "line" || d.target === "enemy") return "bolt";
      return "field";
    }
    return d.delivery === "field" || d.area?.shape === "radius" ? "field" : "other";
  }
  function stripFor(def) {
    if (!def) return null;
    const table = STRIP_SHAPES[stripShape(def)], el = CONCEPT_ELEMENT[(def.concepts || [])[0] || def.concept] || CHANNEL_ELEMENT[def.damageType || def.channel] || "*";
    const name = table[el] || table["*"];
    return name ? `fx/spells/${name}` : null;
  }
  function elementFor(cue) {
    const c = cue || {};
    return CONCEPT_ELEMENT[c.concept] || CHANNEL_ELEMENT[c.damageType] || null;
  }
  function utilityFor(cue) {
    const c = cue || {};
    return EFFECT_UTILITY[c.effect] || (c.type === "summon" ? "summon" : null);
  }
  function step(p, n) { return Math.min(n, 1 + Math.floor(Math.max(0, Math.min(0.9999, p == null ? 0 : p)) * n)); }

  const DELIVERY_FRAMES = { hit: 8, burst: 9 };
  // Shape by delivery (docs/fx-upgrade.md 2.1): contact uses fx/hit, field uses fx/burst, placed uses linger,
  // self uses utility/cast aura, and line keeps projectile + element impact.
  const DELIVERY_SHAPES = {
    line: {
      projectile: (el, p) => `fx/${el}/projectile-${step(p, PHASES.projectile)}`,
      stamp: (el, p) => `fx/${el}/impact-${step(p, PHASES.impact)}`,
    },
    contact: {
      stamp: (_el, p) => `fx/hit/frame-${step(p, DELIVERY_FRAMES.hit)}`,
    },
    field: {
      stamp: (_el, p) => `fx/burst/frame-${step(p, DELIVERY_FRAMES.burst)}`,
      ring: (_el, p) => `fx/burst/frame-${step(p * 2, DELIVERY_FRAMES.burst)}`,
      rise: (el, p) => `fx/${el}/linger-${step(1 - p, PHASES.linger)}`,
    },
    placed: {
      stamp: (el, p) => `fx/${el}/linger-${step(p, PHASES.linger)}`,
      rise: (el, p) => `fx/${el}/linger-${step(1 - p, PHASES.linger)}`,
    },
    self: {
      aura: (el, p, util) => util ? `fx/${util}/frame-${step(p, UTILITY[util])}` : `fx/${el}/cast-${step(p, PHASES.cast)}`,
      ring: (el, p, util) => util ? `fx/${util}/frame-${step(p * 2, UTILITY[util])}` : `fx/${el}/cast-${step(p * 2, PHASES.cast)}`,
    },
  };
  // groups: [{ cue, ops }] from the effect player. Returns [{ src, at:[x,y], angle, size, alpha }]
  // with `at` in tile coordinates and `size` in tiles.
  function draws(groups) {
    const out = [];
    for (const g of groups || []) {
      if (!g) continue;
      const el = elementFor(g.cue), util = utilityFor(g.cue), sig = SIGNATURE[g.cue?.ability] || null;
      if (!el && !util && !sig) continue;
      const del = g.cue?.delivery;
      const shape = (del && Object.hasOwn(DELIVERY_SHAPES, del)) ? DELIVERY_SHAPES[del] : DELIVERY_SHAPES.line;
      for (const op of g.ops || []) {
        const p = op.p == null ? 1 : op.p;
        if (op.op === "stamp" && op.at) {
          if (Array.isArray(sig?.impact)) out.push({ src: sig.impact[step(p, sig.impact.length) - 1], at: op.at.slice(0, 2), angle: 0, size: 1.5, alpha: 1 });
          else if (sig?.impact) out.push({ src: sig.impact, at: op.at.slice(0, 2), angle: 0, size: 1.5, alpha: 1 });
          else if (util) out.push({ src: `fx/${util}/frame-${step(p, UTILITY[util])}`, at: op.at.slice(0, 2), angle: 0, size: 1.5, alpha: 1 });
          else if (el) out.push({ src: (shape.stamp || DELIVERY_SHAPES.line.stamp)(el, p), at: op.at.slice(0, 2), angle: 0, size: 1.5, alpha: 1 });
        } else if (op.op === "polyline" && op.head && !op.hold && !op.dash && (el || sig?.projectile) && p < 1 && (op.points || []).length > 1) {
          const pts = op.points, a = pts[pts.length - 2], b = pts[pts.length - 1];
          out.push({ src: Array.isArray(sig?.projectile) ? sig.projectile[step(p, sig.projectile.length) - 1] : (sig?.projectile || (shape.projectile || DELIVERY_SHAPES.line.projectile)(el, p)), at: [b[0], b[1]], angle: Math.atan2(b[1] - a[1], b[0] - a[0]), size: 1, alpha: 1 });
        } else if (op.op === "rise" && el) {
          const src = (shape.rise || ((e, t) => `fx/${e}/linger-${step(1 - t, PHASES.linger)}`))(el, p);
          for (const t of op.tiles || []) out.push({ src, at: [t[0], t[1]], angle: 0, size: 1, alpha: 0.9 });
        } else if (op.op === "aura" && op.origin && (util || el)) {
          if (util) out.push({ src: `fx/${util}/frame-${step(p, UTILITY[util])}`, at: op.origin.slice(0, 2), angle: 0, size: 1.6, alpha: 1 });
          else if (shape.aura) out.push({ src: shape.aura(el, p, util), at: op.origin.slice(0, 2), angle: 0, size: 1.4, alpha: 1 });
          else out.push({ src: `fx/${el}/cast-${step(p, PHASES.cast)}`, at: op.origin.slice(0, 2), angle: 0, size: 1.4, alpha: 1 });
        } else if (op.op === "ring" && op.origin && (util || el) && p < 0.5) {
          const src = util ? `fx/${util}/frame-${step(p * 2, UTILITY[util])}` : (shape.ring ? shape.ring(el, p, util) : `fx/${el}/cast-${step(p * 2, PHASES.cast)}`);
          out.push({ src, at: op.origin.slice(0, 2), angle: 0, size: 1.4, alpha: 1 });
        }
      }
    }
    return out;
  }

  // Body auras: the upright power and plant-communing art (sprites/auras/power-*, commune-*), one frame each,
  // drawn behind a unit. They show a state the engine already holds; the ground rings in auras/auras.js are separate.
  const POWER = ["surge", "shatter", "storm", "wind", "dark", "ascend", "bolt", "divine"];
  const COMMUNE = ["vine", "blossom", "thorn", "fern", "broadleaf", "seed", "root", "water"];
  function bodyAura(actor, rules) {
    const a = actor || {};
    if (a.defeated) return null;
    if (a.communed && COMMUNE.includes(a.communed.aura)) return `commune-${a.communed.aura}`;
    if (a.summon && a.summon.trueForm) return a.summon.key === "zherm" ? "power-shatter" : "power-divine";   // Zherm rages
    if (a.boss && a.conditions && a.conditions.enraged) return "power-dark";
    const max = rules && rules.ultimateChargeMax;
    if (max && (a.ultimateCharge || 0) >= max && !a.aura) return "power-surge";
    return null;
  }

  // Every file this module can ask for, for the importer check and preloading.
  function files() {
    const out = [];
    for (const el of ELEMENTS) for (const [ph, n] of Object.entries(PHASES)) for (let i = 1; i <= n; i++) out.push(`fx/${el}/${ph}-${i}`);
    for (const [u, n] of Object.entries(UTILITY)) for (let i = 1; i <= n; i++) out.push(`fx/${u}/frame-${i}`);
    for (const [k, n] of Object.entries(DELIVERY_FRAMES)) for (let i = 1; i <= n; i++) out.push(`fx/${k}/frame-${i}`);
    for (const name of new Set(Object.values(STRIP_SHAPES).flatMap((t) => Object.values(t)))) out.push(`fx/spells/${name}`);
    for (const s of Object.values(SIGNATURE)) for (const v of Object.values(s)) out.push(...(Array.isArray(v) ? v : [v]));
    for (const frame of WARDEN_FREESTYLE) out.push(`fx/musical/${frame.name}`);
    return out;
  }

  return { bodyCastFor, bodyCastFrame, WARDEN_FREESTYLE, STRIP_SHAPES, DELIVERY_SHAPES, stripShape, stripFor, SIGNATURE, PHASES, ELEMENTS, UTILITY, STATUS, CONCEPT_ELEMENT, CHANNEL_ELEMENT, EFFECT_UTILITY, elementFor, utilityFor, draws, files, POWER, COMMUNE, bodyAura };
});
