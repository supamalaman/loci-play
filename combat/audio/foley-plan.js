"use strict";
// Loci foley planner (FY0, cursor-foley-sound-spec): pure cue planning, no audio.
//
// plan(logSlice, ctx) turns the log entries of one act() into a list of cues
// { at_ms, kind, family, part, weight, pan, seed }. It reads only the log slice,
// the tile characters and the weather id from ctx: { tileAt, step, target, weather, night,
// count }. tileAt(x, y) gives the character of a tile, so each step sounds like the tile its
// own entry ends on and each hit like the tile it landed on; step and target are the
// characters used when there is no lookup or the entry names no tile. count is the `count`
// the last plan gave back, so the variation carries on from one action to the next.
// It never reads or writes engine state and never calls the engine's rng — variation
// is a counter-based walk over a fixed permutation, so the same slice and context
// always give the identical cue list.
//
// Families are the spec's seven, verbatim (cursor-foley-sound-spec §2): they group by
// character, not by terrain-data tags (a wooden bridge is timber, thorn rubble is brush).
// Kinds: "footfall" (a family step) + "gear" (the gear layer), "hit" in three parts
// ("transient", "body", "tail"; the tail follows the target tile's family), "bed"
// (one per weather state, plus night). Entry order sets the base time (100 ms apart;
// FY3 reads the beat script for the pre-impact hold). Weights are provisional.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatFoleyPlan = factory();
})(typeof self !== "undefined" ? self : this, function () {

  // ── families (spec §2, verbatim) ─────────────────────────────────────────
  var FAMILIES = {
    hard:   { chars: [".", "#", "/", "="] },
    soil:   { chars: [",", "m"] },
    water:  { chars: ["w", "~"] },
    brush:  { chars: ["h", "T", "*", "^"] },
    timber: { chars: ["b", "d"] },
    ice:    { chars: ["i", "c", "f"] },
    rubble: { chars: ["r"] },
  };

  function familyOf(ch) {
    for (var name in FAMILIES) {
      if (FAMILIES[name].chars.indexOf(ch) !== -1) return name;
    }
    return null;
  }

  // ── deterministic variation (no engine rng) ──────────────────────────────
  // A fixed permutation of 8 variant slots: cycling never repeats a variant twice
  // in a row, and every draw is a pure function of the draw counter.
  var ORDER = [3, 0, 5, 1, 6, 2, 7, 4];

  function unit(n) {
    // A deterministic 0..1 from a counter (splitmix-style, 32-bit).
    var x = (n + 0x9E3779B9) >>> 0;
    x = Math.imul(x ^ (x >>> 16), 0x21F0AAAD);
    x = Math.imul(x ^ (x >>> 15), 0x735A2D97);
    x = (x ^ (x >>> 15)) >>> 0;
    return x / 4294967296;
  }

  function vary(counter) {
    return {
      variant: ORDER[counter % ORDER.length],
      pitch: 1 + (unit(counter * 2) * 2 - 1) * 0.05,   // ±5%
      gain: 1 + (unit(counter * 2 + 1) * 2 - 1) * 0.10, // ±10%
      pan: ((counter * 37) % 21 - 10) / 10 * 0.3,       // ±0.3, deterministic
    };
  }

  // ── beds (spec §2: seven weathers + night; fog, rain, squall differ) ─────
  // Provisional filter voices: { filterHz, lfoHz, level }.
  var BEDS = {
    sunny:    { filterHz: 2400, lfoHz: 0.05, level: 0.10 },
    overcast: { filterHz: 1600, lfoHz: 0.05, level: 0.10 },
    rain:     { filterHz: 3200, lfoHz: 0.20, level: 0.22 },
    windy:    { filterHz: 900,  lfoHz: 0.30, level: 0.20 },
    squall:   { filterHz: 2600, lfoHz: 0.45, level: 0.30 },
    fog:      { filterHz: 500,  lfoHz: 0.03, level: 0.16 },
    heat:     { filterHz: 2000, lfoHz: 0.04, level: 0.08 },
    night:    { filterHz: 300,  lfoHz: 0.02, level: 0.14 },
  };

  function bedFor(weather, night) {
    if (night) return { key: "night", voice: BEDS.night };
    if (Object.prototype.hasOwnProperty.call(BEDS, weather)) return { key: weather, voice: BEDS[weather] };
    return null;
  }

  var STEP_MS = 100;
  var HIT_AT = { transient: 0, body: 8, tail: 40 };
  var WEIGHT = { footfall: 0.5, gear: 0.3, transient: 0.9, body: 0.7, tail: 0.4 };

  // The tile an entry is about: where a hit landed, or where a move ended.
  function placeOf(entry) {
    var way = entry.path || entry.tiles;
    return entry.at || (way && way[way.length - 1]) || null;
  }

  function plan(logSlice, ctx) {
    ctx = ctx || {};
    var cues = [], unmapped = [], seenUnmapped = {};
    var first = ctx.count > 0 ? Math.floor(ctx.count) : 0, counter = first;
    function groundOf(entry, spare) {
      var p = typeof ctx.tileAt === "function" ? placeOf(entry) : null;
      return p ? ctx.tileAt(p[0], p[1]) : spare;
    }
    function cue(at_ms, kind, family, part, weight) {
      var v = vary(counter);
      cues.push({ at_ms: at_ms, kind: kind, family: family, part: part, weight: weight,
                  pan: v.pan, seed: counter, variant: v.variant, pitch: v.pitch, gain: v.gain });
      counter += 1;
    }
    function noteUnmapped(ch) {
      if (ch == null || seenUnmapped[ch]) return;
      seenUnmapped[ch] = true;
      if (familyOf(ch) === null) unmapped.push(ch);
    }
    (logSlice || []).forEach(function (entry, i) {
      if (!entry || typeof entry.kind !== "string") return;
      var at = i * STEP_MS;
      if (entry.kind === "move") {
        if (entry.forced) return;   // shoved, pulled or carried: nobody took a step
        var under = groundOf(entry, ctx.step), step = familyOf(under);
        noteUnmapped(under);
        if (!step) return;
        cue(at, "footfall", step, null, WEIGHT.footfall);
        cue(at, "gear", step, null, WEIGHT.gear);
      } else if (entry.kind === "damage") {
        var struck = groundOf(entry, ctx.target), target = familyOf(struck);
        noteUnmapped(struck);
        if (!target) return;
        ["transient", "body", "tail"].forEach(function (part) {
          cue(at + HIT_AT[part], "hit", target, part, WEIGHT[part]);
        });
      }
    });
    var bed = bedFor(ctx.weather, ctx.night);
    if (bed) {
      var v = vary(counter);
      cues.push({ at_ms: 0, kind: "bed", family: "bed." + bed.key, part: null,
                  weight: bed.voice.level, pan: 0, seed: counter,
                  variant: v.variant, pitch: 1, gain: v.gain, voice: bed.voice });
      counter += 1;
    }
    // A plan of exactly 8 or 16 draws would open the next one on the same variant.
    if (counter > first && (counter - first) % ORDER.length === 0) counter += 1;
    return { cues: cues, unmapped: unmapped, count: counter };
  }

  return { plan: plan, familyOf: familyOf, bedFor: bedFor, FAMILIES: FAMILIES, BEDS: BEDS, vary: vary };
});
