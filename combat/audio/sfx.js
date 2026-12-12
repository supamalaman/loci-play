"use strict";
// Combat & Ritual SFX player (SFX1, R-20261205-49): file://-safe pipe sharing
// loci-mute with tracks.js, independent loci-sfx-vol, 80ms per-id cooldown,
// ±4% pitch jitter, and a pure log→id mapper. Assets land with SFX0.
//   MANIFEST / resolve(id)     → clip list + URL under combat/audio/sfx/
//   eventFor(entry)            → up to 3 SFX ids for one log entry (or null)
//   play / playLog             → overlap via injectable io; mute & cooldown
//   setVolume / volume / enabled / setEnabled
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatSfx = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const COOLDOWN_MS = 80;
  const JITTER = 0.04; // ±4% → playbackRate in [0.96, 1.04]
  const DEFAULT_VOL = 0.75;
  const MAX_PER_ACTION = 3;

  const MANIFEST = {
    dir: "sfx",
    defaultVolume: DEFAULT_VOL,
    cooldownMs: COOLDOWN_MS,
    jitter: JITTER,
    clips: [
      "strike-hit", "heavy-hit", "guard-ring", "parry-clang", "ward-shatter",
      "dodge-whoosh", "knockback-thud", "ko-fall", "dream-open", "dream-imbue-flare",
      "dream-collapse", "vow-seal", "inspiration-spark", "soul-wound", "astral-project",
      "astral-snap", "warp-blink", "orgonite-pulse", "camp-crackle", "meal-clink",
      "ship-alarm", "ship-touchdown", "turn-chime", "menu-click",
    ],
  };

  let on = false;   // R-20261210-03: combat SFX start off until the player switches sound on
  try { on = (typeof localStorage !== "undefined" && localStorage.getItem("loci-mute")) === "0"; } catch (e) { /* private mode: sound off */ }
  let vol = DEFAULT_VOL;
  try {
    if (typeof localStorage !== "undefined") {
      const raw = localStorage.getItem("loci-sfx-vol");
      if (raw != null && raw !== "") {
        const n = Number(raw);
        if (Number.isFinite(n)) vol = Math.min(1, Math.max(0, n));
      }
    }
  } catch (e) { /* ignore */ }

  const lastPlayed = new Map(); // id → timestamp ms
  let jitterSeq = 0;

  function setEnabled(v) {
    on = !!v;
    try { if (typeof localStorage !== "undefined") localStorage.setItem("loci-mute", on ? "0" : "1"); } catch (e) { /* ignore */ }
  }
  const enabled = () => on;

  function setVolume(v) {
    const n = Number(v);
    vol = Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : DEFAULT_VOL;
    try { if (typeof localStorage !== "undefined") localStorage.setItem("loci-sfx-vol", String(vol)); } catch (e) { /* ignore */ }
    return vol;
  }
  const volume = () => vol;

  function resolve(id, { base = "combat/audio" } = {}) {
    if (!MANIFEST.clips.includes(id)) return [];
    return [`${base}/${MANIFEST.dir}/${id}.mp3`];
  }

  // Bounded jitter in [1-JITTER, 1+JITTER]; deterministic walk so tests can pin the range.
  function jitterRate() {
    const step = (jitterSeq++ % 9) / 8; // 0..1
    return 1 - JITTER + step * (2 * JITTER);
  }

  const defaultIO = () => (typeof Audio !== "undefined" ? new Audio() : null);

  function play(id, { io = defaultIO, now = Date.now(), base, rate } = {}) {
    if (!on || !MANIFEST.clips.includes(id)) return null;
    const prev = lastPlayed.get(id) || 0;
    if (now - prev < COOLDOWN_MS) return null;
    const urls = resolve(id, base ? { base } : {});
    if (!urls.length) return null;
    const el = io();
    if (!el) return null;
    const playbackRate = rate != null ? rate : jitterRate();
    el.volume = vol;
    try { el.playbackRate = playbackRate; } catch (e) { /* fixed-rate stubs */ }
    el.src = urls[0];
    try { const p = el.play?.(); if (p?.catch) p.catch(() => {}); } catch (e) { /* autoplay gate */ }
    lastPlayed.set(id, now);
    return el;
  }

  // Core combat + ritual kinds (SFX1) plus Weave mappings (SFX3). Neighbor kinds use safe property checks.
  function eventFor(entry) {
    if (!entry || typeof entry !== "object") return null;
    const kind = entry.kind;
    const text = typeof entry.text === "string" ? entry.text : "";
    const out = [];
    const add = (id) => { if (id && !out.includes(id) && out.length < MAX_PER_ACTION) out.push(id); };

    if (kind === "damage" || kind === "hit" || kind === "strike") {
      add(entry.amount >= 8 ? "heavy-hit" : "strike-hit");
      if (entry.spiritual === true) add("soul-wound");
    } else if (kind === "guard" || kind === "block") {
      add("guard-ring");
    } else if (kind === "parry") {
      add("parry-clang");
    } else if (kind === "wardBreak" || kind === "ward-shatter") {
      add("ward-shatter");
    } else if (kind === "dodge" || kind === "evade") {
      add("dodge-whoosh");
    } else if (kind === "knockback" || kind === "push") {
      add("knockback-thud");
    } else if (kind === "defeat" || kind === "ko" || kind === "fallen") {
      add("ko-fall");
    } else if (kind === "dreamCollapse" || kind === "dream-collapse" || ((kind === "dreamSpace" || kind === "dream-open") && /collapse|eats its walls/i.test(text))) {
      add("dream-collapse");
    } else if (kind === "dreamImbue" || kind === "dream-imbue" || kind === "imbue" || (kind === "aura" && /imbues the dream/i.test(text))) {
      add("dream-imbue-flare");
    } else if (kind === "dreamSpace" || kind === "dream-open" || kind === "dream_opened") {
      add("dream-open");
    } else if (kind === "vow" || kind === "vowSeal") {
      add("vow-seal");
    } else if (kind === "inspiration") {
      add("inspiration-spark");
    } else if (kind === "astral") {
      if (/project/i.test(text) || entry.cause === "project") add("astral-project");
      else if (/snap|returns to|soul-shaken|stranded|fades/i.test(text) || entry.cause === "snap") add("astral-snap");
      else add("astral-project");
    } else if (kind === "orgonite" || kind === "orgoniteGround" || kind === "orgonite-pulse") {
      add("orgonite-pulse");
    } else if (kind === "warp" || kind === "teleport" || kind === "warp-blink" || kind === "blink") {
      add("warp-blink");
    } else if (kind === "camp" || kind === "campfire") {
      add("camp-crackle");
    } else if (kind === "meal" || kind === "food" || kind === "banquet") {
      add("meal-clink");
    } else if (kind === "shipLanding" || kind === "ship-landing" || kind === "shipLandingAlarm") {
      add(entry.phase === "touchdown" || /touchdown|settles|lands/i.test(text) ? "ship-touchdown" : "ship-alarm");
      if (entry.phase === "both" || entry.both === true) { add("ship-alarm"); add("ship-touchdown"); }
    } else if (kind === "shipTouchdown" || kind === "ship-touchdown") {
      add("ship-touchdown");
    } else if (kind === "shipAlarm" || kind === "ship-alarm") {
      add("ship-alarm");
    } else if (kind === "turn" || kind === "turnStart") {
      add("turn-chime");
    } else if (kind === "menu" || kind === "click") {
      add("menu-click");
    } else if (entry.spiritual === true && (kind === "damage" || entry.amount != null)) {
      add("soul-wound");
    }

    return out.length ? out : null;
  }

  function playLog(entries, opts = {}) {
    if (!on || !Array.isArray(entries) || !entries.length) return [];
    const played = [];
    const seen = new Set();
    for (const entry of entries) {
      const ids = eventFor(entry);
      if (!ids) continue;
      for (const id of ids) {
        if (seen.has(id) || played.length >= MAX_PER_ACTION) continue;
        const el = play(id, opts);
        if (el) {
          seen.add(id);
          played.push(id);
        }
      }
      if (played.length >= MAX_PER_ACTION) break;
    }
    return played;
  }

  function _resetForTests() {
    lastPlayed.clear();
    jitterSeq = 0;
  }

  return {
    MANIFEST, resolve, eventFor, play, playLog,
    setVolume, volume, setEnabled, enabled,
    COOLDOWN_MS, JITTER, MAX_PER_ACTION, _resetForTests,
  };
});
