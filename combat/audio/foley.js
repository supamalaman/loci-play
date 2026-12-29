"use strict";
// Loci foley runtime (FY1, cursor-foley-sound-spec): plays foley-plan.js cues.
//
// Lazy: no AudioContext exists before the first gesture (unlock()). Three buses
// (foley, bed, pocket) under one master with -6 dB headroom, times setVolume(). A 24-voice
// pool: the 25th voice steals the oldest with a 15 ms fade, never the weather bed. A bed that
// is already on is left alone; a new one crossfades over 400 ms. silence() stops everything,
// the bed and sounds still to come included. Every ramp uses setTargetAtTime, and every gain
// starts at its own level: a new gain node is at 1, which would open each sound at full.
// Suspend on hidden, resume on visible (with the iOS suspend-then-resume recovery).
// Silent under params.fast, testBattle(), cueSilent, mute, or with no context.
//
// The context is injectable: createFoley({ ctx }) takes a real AudioContext or a
// fake with the same surface, so Node tests drive the whole runtime with no audio.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatFoley = factory();
})(typeof self !== "undefined" ? self : this, function () {

  var MAX_VOICES = 24;
  var STEAL_FADE = 0.015;
  var BED_FADE = 0.4;
  var MASTER_GAIN = Math.pow(10, -6 / 20); // -6 dB headroom

  function createFoley(opts) {
    opts = opts || {};
    var ctx = opts.ctx || null;         // injected (tests) or created at unlock()
    var createCtx = opts.createCtx || null;
    var state = {
      unlocked: false, suspended: false,
      master: null, buses: null, pool: [], noiseBuf: null, bedVoice: null, bedKey: null,
      leaving: [],   // beds on their way out
      volume: 1,
    };

    function ensureNoise() {
      if (state.noiseBuf || !ctx) return state.noiseBuf;
      var len = Math.floor(ctx.sampleRate * 1);
      var buf = ctx.createBuffer(1, len, ctx.sampleRate);
      var data = buf.getChannelData(0);
      var seed = 0xF01E;
      for (var i = 0; i < len; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; // deterministic bed/noise, not engine rng
        data[i] = (seed / 4294967296) * 2 - 1;
      }
      state.noiseBuf = buf;
      return buf;
    }

    function buildGraph() {
      state.master = ctx.createGain();
      state.master.gain.value = MASTER_GAIN * state.volume;
      state.master.connect(ctx.destination);
      state.buses = {};
      ["foley", "bed", "pocket"].forEach(function (name) {
        var g = ctx.createGain();
        g.connect(state.master);
        state.buses[name] = g;
      });
    }

    function unlock() {
      if (state.unlocked) return true;
      if (!ctx && typeof createCtx === "function") ctx = createCtx();
      if (!ctx) return false;
      if (typeof ctx.resume === "function" && ctx.state === "suspended") {
        try { ctx.resume(); } catch (e) { /* recovered below */ }
      }
      buildGraph();
      ensureNoise();
      state.unlocked = true;
      state.suspended = false;
      if (typeof document !== "undefined" && document.addEventListener && !unlock.listening) {
        unlock.listening = true;
        document.addEventListener("visibilitychange", function () {
          if (typeof document.hidden === "undefined") return;
          if (document.hidden) suspend();
          else resume();
        });
      }
      return true;
    }

    function shutdownVoice(v, when, fade) {
      fade = fade || STEAL_FADE;
      try {
        v.gain.gain.setTargetAtTime(0, when, fade / 3);
        v.nodes.forEach(function (n) { if (n.stop) { try { n.stop(when + fade * 2); } catch (e) {} } });
      } catch (e) {}
    }

    function stealOldest(at) {
      var oldest = null;
      state.pool.forEach(function (v) {
        if (v === state.bedVoice || v.stopAt <= at) return;
        if (!oldest || v.startedAt < oldest.startedAt) oldest = v;
      });
      if (oldest) {
        shutdownVoice(oldest, at);
        state.pool.splice(state.pool.indexOf(oldest), 1);
      }
    }

    function spawn(bus, at, dur, c) {
      prune();
      if (state.pool.filter(function (v) { return v.stopAt > at; }).length >= MAX_VOICES) stealOldest(at);
      var gain = ctx.createGain(), out = state.buses[bus] || state.buses.foley;
      gain.gain.value = 0;
      var voice = { gain: gain, nodes: [gain], startedAt: at, stopAt: at + dur, pitch: c.pitch || 1 };
      if (c.pan != null && typeof ctx.createStereoPanner === "function") {
        var side = ctx.createStereoPanner();
        side.pan.value = c.pan;   // the middle too: a panner turns a sound down a little, so they all go through one
        side.connect(out);
        voice.nodes.push(side);
        out = side;
      }
      gain.connect(out);
      state.pool.push(voice);
      return voice;
    }

    function burst(voice, at, freq, q, peak, dur) {
      var src = ctx.createBufferSource();
      src.buffer = ensureNoise();
      src.loop = true;
      var filt = ctx.createBiquadFilter();
      filt.type = "bandpass";
      filt.frequency.setTargetAtTime(freq * voice.pitch, at, 0.004);
      filt.Q.setTargetAtTime(q, at, 0.004);
      src.connect(filt);
      filt.connect(voice.gain);
      voice.gain.gain.setTargetAtTime(peak, at, 0.003);
      voice.gain.gain.setTargetAtTime(0, at + dur * 0.6, dur * 0.15);
      voice.nodes.push(src, filt);
      try { src.start(at); src.stop(at + dur + 0.05); } catch (e) {}
    }

    function tone(voice, at, freq, peak, dur, type) {
      var osc = ctx.createOscillator();
      osc.type = type || "triangle";
      osc.frequency.setTargetAtTime(freq * voice.pitch, at, 0.005);
      osc.connect(voice.gain);
      voice.gain.gain.setTargetAtTime(peak, at, 0.004);
      voice.gain.gain.setTargetAtTime(0, at + dur * 0.7, dur * 0.12);
      voice.nodes.push(osc);
      try { osc.start(at); osc.stop(at + dur + 0.05); } catch (e) {}
    }

    // family -> { transient Hz, body Hz, bodyType } (provisional voices).
    var VOICE = {
      hard:   { t: 5200, b: 320, type: "square" },
      soil:   { t: 2600, b: 180, type: "triangle" },
      water:  { t: 3400, b: 700, type: "sine" },
      brush:  { t: 4200, b: 500, type: "sawtooth" },
      timber: { t: 3000, b: 240, type: "triangle" },
      ice:    { t: 6800, b: 900, type: "sine" },
      rubble: { t: 2200, b: 140, type: "square" },
    };

    function playCue(c, conds) {
      conds = conds || {};
      if (!state.unlocked || !ctx) return false;
      if (conds.fast || conds.testBattle || conds.cueSilent || conds.muted) return false;
      var at = ctx.currentTime + Math.max(0, (c.at_ms || 0) / 1000);
      if (c.kind === "bed") {
        startBed(c, at);
        return true;
      }
      var v = VOICE[c.family] || VOICE.soil;
      var peak = Math.min(1, (c.weight || 0.5) * (c.gain || 1));
      if (c.kind === "footfall") {
        var vf = spawn("foley", at, 0.12, c);
        burst(vf, at, v.b * 4, 1.2, peak, 0.12);
      } else if (c.kind === "gear") {
        var vg = spawn("foley", at, 0.09, c);
        tone(vg, at, v.b * 2, peak * 0.7, 0.09, "sine");
      } else if (c.kind === "hit") {
        var vh = spawn("foley", at, c.part === "tail" ? 0.5 : 0.2, c);
        if (c.part === "transient") burst(vh, at, v.t, 0.9, peak, 0.06);
        else if (c.part === "body") { burst(vh, at, v.b * 3, 1.1, peak, 0.18); tone(vh, at, v.b, peak * 0.8, 0.18, v.type); }
        else burst(vh, at, v.b * 2, 0.8, peak * 0.6, 0.5);
      } else {
        return false;
      }
      return true;
    }

    // Forget what has finished by now, not by the time of a sound still to come: silence() must reach the rest.
    function prune() {
      var over = function (v) { return v.stopAt > ctx.currentTime - 0.1; };
      state.pool = state.pool.filter(over);
      state.leaving = state.leaving.filter(over);
    }

    function startBed(c, at) {
      if (state.bedVoice && state.bedKey === c.family) return;   // the same weather: let it play
      var voice = c.voice || {};
      stopBed(at, BED_FADE);
      var v = spawn("bed", at, Infinity, {});
      var src = ctx.createBufferSource();
      src.buffer = ensureNoise();
      src.loop = true;
      var filt = ctx.createBiquadFilter();
      filt.type = "lowpass";
      filt.frequency.setTargetAtTime(voice.filterHz || 1200, at, 0.4);
      var lfo = ctx.createOscillator();
      lfo.frequency.setTargetAtTime(voice.lfoHz || 0.1, at, 0.4);
      var lfoGain = ctx.createGain();
      lfoGain.gain.setTargetAtTime((voice.level || 0.1) * 200, at, 0.4);
      lfo.connect(lfoGain);
      lfoGain.connect(filt.frequency);
      src.connect(filt);
      filt.connect(v.gain);
      v.gain.gain.setTargetAtTime(voice.level || 0.1, at, BED_FADE / 3);
      v.nodes.push(src, filt, lfo, lfoGain);
      try { src.start(at); lfo.start(at); } catch (e) {}
      state.bedVoice = v;
      state.bedKey = c.family;
    }

    function stopBed(at, fade) {
      if (state.bedVoice) {
        var when = at != null ? at : ctx.currentTime;
        shutdownVoice(state.bedVoice, when, fade);
        state.bedVoice.stopAt = when + (fade || STEAL_FADE) * 2;
        state.leaving.push(state.bedVoice);
        var i = state.pool.indexOf(state.bedVoice);
        if (i !== -1) state.pool.splice(i, 1);
        state.bedVoice = null;
        state.bedKey = null;
      }
    }

    // Everything stops now: the bed, a bed still fading out, what is playing and what is planned.
    function silence() {
      if (!ctx || !state.unlocked) return;
      stopBed();
      state.pool.concat(state.leaving).forEach(function (v) { shutdownVoice(v, ctx.currentTime); });
      state.pool = [];
      state.leaving = [];
    }

    // 0 to 1, for footsteps, hits and weather together. Kept if it is set before the first press.
    function setVolume(v) {
      if (typeof v !== "number" || !isFinite(v)) return state.volume;
      state.volume = Math.max(0, Math.min(1, v));
      if (state.master) state.master.gain.setTargetAtTime(MASTER_GAIN * state.volume, ctx.currentTime, 0.01);
      return state.volume;
    }

    function suspend() {
      if (!ctx || state.suspended) return;
      state.suspended = true;
      if (typeof ctx.suspend === "function") { try { ctx.suspend(); } catch (e) {} }
    }

    function resume() {
      if (!ctx || !state.unlocked) return;
      state.suspended = false;
      if (typeof ctx.resume !== "function") return;
      try {
        var r = ctx.resume();
        // iOS "suspend then resume": if the context stays suspended outside a
        // gesture, the next unlock() rebuilds the graph instead of failing.
        if (r && typeof r.then === "function") {
          r.then(function () {
            if (ctx.state === "suspended" && state.unlocked) state.suspended = true;
          }, function () { state.suspended = true; });
        } else if (ctx.state === "suspended") {
          state.suspended = true;
        }
      } catch (e) { state.suspended = true; }
    }

    function playCues(cues, conds) {
      if (!Array.isArray(cues)) return 0;
      var n = 0;
      cues.forEach(function (c) { if (playCue(c, conds)) n++; });
      return n;
    }

    return {
      unlock: unlock, playCue: playCue, playCues: playCues,
      suspend: suspend, resume: resume, stopBed: stopBed,
      silence: silence, setVolume: setVolume,
      MAX_VOICES: MAX_VOICES, STEAL_FADE: STEAL_FADE,
      _state: state,   // tests only
    };
  }

  return { createFoley: createFoley, MAX_VOICES: MAX_VOICES, STEAL_FADE: STEAL_FADE };
});
