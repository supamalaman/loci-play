"use strict";
// Green Fence F0 (gemini-green-fence-spec): pure deterministic text-scenario kernel + "something else..." intent matcher.
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./fence-data.js"), require("./fence-grammar.js"));
  } else {
    root.ConceptCombatFenceEngine = factory(root.ConceptCombatFenceData, root.ConceptCombatFenceGrammar);
  }
})(typeof self !== "undefined" ? self : this, function (Data, Grammar) {
  const clamp = (v, min, max) => Math.max(min ?? -Infinity, Math.min(max ?? Infinity, v));
  const clone = (x) => JSON.parse(JSON.stringify(x));

  function checkCond(cond, state, tags, move) {
    if (!cond) return true;
    if (typeof cond === "function") return !!cond(state, tags, move);
    if (cond.hasTag && !tags.includes(cond.hasTag)) return false;
    if (cond.lacksTag && tags.includes(cond.lacksTag)) return false;
    if (cond.verb && move?.verb !== cond.verb) return false;
    if (cond.object && move?.object !== cond.object) return false;
    if (cond.manner && move?.manner !== cond.manner) return false;
    if (cond.state) {
      for (const [k, bound] of Object.entries(cond.state)) {
        const val = state[k] ?? 0;
        if (bound.min != null && val < bound.min) return false;
        if (bound.max != null && val > bound.max) return false;
      }
    }
    if (cond.facets) {
      for (const [k, bound] of Object.entries(cond.facets)) {
        const val = cond._facets?.[k] ?? 0;
        if (bound.min != null && val < bound.min) return false;
        if (bound.max != null && val > bound.max) return false;
      }
    }
    return true;
  }

  function createRun(scenario, seed = 1) {
    const state = {}, ranges = {};
    for (const [k, spec] of Object.entries(scenario.state || {})) {
      const isObj = spec && typeof spec === "object";
      state[k] = isObj ? (spec.init ?? spec.min ?? 0) : spec;
      if (isObj) ranges[k] = [spec.min ?? -Infinity, spec.max ?? Infinity];
    }
    const facets = {};
    for (const f of scenario.facets || []) facets[f] = 0;
    return { scenarioId: scenario.id, seed: String(seed), step: 0, state, ranges, facets, tags: [], log: [], improvised: 0, ended: false, ending: null };
  }

  function availableMoves(scenario, run) {
    const out = [];
    for (const m of scenario.moves || []) {
      if (!checkCond(m.when, run.state, run.tags, null)) continue;
      const objects = (m.objects || [null]).filter((o) => !o || typeof o === "string" || checkCond(o.when, run.state, run.tags, null));
      const manners = (m.manners || [null]).filter((mn) => !mn || typeof mn === "string" || checkCond(mn.when, run.state, run.tags, null));
      if (!objects.length || !manners.length) continue;
      out.push({ verb: m.verb, label: m.label || m.verb, objects: objects.map((o) => (typeof o === "string" ? o : o?.id || null)), manners: manners.map((mn) => (typeof mn === "string" ? mn : mn?.id || null)) });
    }
    return out;
  }

  function tokenize(text) {
    if (typeof text !== "string") return [];
    return text.toLowerCase().replace(/[^a-z0-9\s_'-]/g, " ").split(/\s+/).filter(Boolean).slice(0, 64);
  }

  function matchIntent(scenario, run, rawText) {
    const tokens = tokenize(typeof rawText === "string" ? rawText.slice(0, 512) : "");
    const avail = availableMoves(scenario, run);
    if (!tokens.length || !avail.length) {
      return { kind: "improvised", line: Data.FENCE_TEXT.noMatch[0], cost: 0, tag: "improvised" };
    }
    const intents = scenario.intents || {};
    const verbSyn = { ...Data.SHARED_INTENTS.verbs, ...(intents.verbs || {}) };
    const objSyn = intents.objects || {};
    const manSyn = { ...Data.SHARED_INTENTS.manners, ...(intents.manners || {}) };

    const scoreFor = (id, synMap) => {
      if (!id) return 0;
      const list = Array.isArray(synMap[id]) ? synMap[id] : [id];
      let hits = 0;
      for (const w of list) if (tokens.includes(String(w).toLowerCase())) hits++;
      return hits;
    };

    const candidates = [];
    for (const mv of avail) {
      const vs = scoreFor(mv.verb, verbSyn);
      if (vs <= 0) continue;
      for (const obj of mv.objects) {
        const os = obj ? scoreFor(obj, objSyn) : 0;
        if (obj && mv.objects.length > 1 && os <= 0 && !tokens.includes(obj.toLowerCase())) continue;
        for (const man of mv.manners) {
          const ms = man ? scoreFor(man, manSyn) : 0;
          const weight = vs * 10 + os * 5 + ms * 2;
          candidates.push({ move: { verb: mv.verb, object: obj, manner: man }, weight });
        }
      }
    }
    if (!candidates.length) {
      return { kind: "improvised", line: Data.FENCE_TEXT.noMatch[0], cost: 0, tag: "improvised" };
    }
    candidates.sort((a, b) => b.weight - a.weight || a.move.verb.localeCompare(b.move.verb) || String(a.move.object || "").localeCompare(String(b.move.object || "")) || String(a.move.manner || "").localeCompare(String(b.move.manner || "")));
    const best = candidates[0].move;
    const desc = [best.verb, best.object, best.manner].filter(Boolean).join(" ");
    return { kind: "matched", move: best, weight: candidates[0].weight, note: `You mean to ${desc}.` };
  }

  function endingSignature(endingId, facets) {
    const keys = Object.keys(facets || {}).sort();
    return `${endingId}:${keys.map((k) => `${k}=${facets[k]}`).join(",")}`;
  }

  function evaluateEnding(scenario, run) {
    for (const end of scenario.endings || []) {
      const c = end.when ? { ...end.when, _facets: run.facets } : null;
      if (end.minStep != null && run.step < end.minStep) continue;
      if (!checkCond(c, run.state, run.tags, null)) continue;
      if (end.facets) {
        let ok = true;
        for (const [k, bound] of Object.entries(end.facets)) {
          const val = run.facets[k] ?? 0;
          if (bound.min != null && val < bound.min) { ok = false; break; }
          if (bound.max != null && val > bound.max) { ok = false; break; }
        }
        if (!ok) continue;
      }
      const sig = endingSignature(end.id, run.facets);
      const text = Grammar.say(end.text || end.recipe || end.title || end.id, { ...run.state, ...run.facets }, `${run.seed}:end:${end.id}:${run.step}`);
      return { id: end.id, signature: sig, text, facets: { ...run.facets }, tags: run.tags.slice() };
    }
    return null;
  }

  function applyMove(scenario, prevRun, moveOrText) {
    if (prevRun.ended) return prevRun;
    const run = clone(prevRun);
    if (typeof moveOrText === "string") {
      const res = matchIntent(scenario, run, moveOrText);
      if (res.kind === "improvised") {
        if (!run.tags.includes("improvised")) run.tags.push("improvised");
        run.improvised += 1;
        run.log.push({ step: run.step, kind: "improvised", text: res.line });
        return run;
      }
      run.log.push({ step: run.step, kind: "intent", text: res.note });
      moveOrText = res.move;
    }
    const move = moveOrText || {};
    const addTags = [move.verb, move.object, move.manner].filter(Boolean);
    for (const t of addTags) if (!run.tags.includes(t)) run.tags.push(t);
    for (const rule of scenario.rules || []) {
      if (!checkCond(rule.when, run.state, run.tags, move)) continue;
      for (const [k, delta] of Object.entries(rule.state || {})) {
        const [min, max] = run.ranges[k] || [-Infinity, Infinity];
        run.state[k] = clamp((run.state[k] ?? 0) + delta, min, max);
      }
      for (const [k, delta] of Object.entries(rule.facets || {})) {
        run.facets[k] = (run.facets[k] ?? 0) + delta;
      }
      for (const t of rule.tags || []) if (!run.tags.includes(t)) run.tags.push(t);
      if (rule.log) run.log.push({ step: run.step + 1, kind: "rule", text: Grammar.say(rule.log, { ...run.state, ...move }, `${run.seed}:${run.step + 1}`) });
    }
    run.step += 1;
    const ending = evaluateEnding(scenario, run);
    if (ending) { run.ended = true; run.ending = ending; }
    return run;
  }

  function replay(scenario, seed, moves = []) {
    let run = createRun(scenario, seed);
    for (const mv of moves) {
      run = applyMove(scenario, run, mv);
      if (run.ended) break;
    }
    return run;
  }

  function checkMastery(scenario, accountFence, ending) {
    const fence = clone(accountFence || { version: 1, crossed: false, entered: {}, runs: {}, mastery: {}, boons: {}, seen: {} });
    const cleared = new Set(fence.mastery?.[scenario.id] || []);
    for (const clause of scenario.mastery || []) {
      let ok = true;
      for (const [k, bound] of Object.entries(clause.facets || {})) {
        const v = ending?.facets?.[k] ?? 0;
        if (bound.min != null && v < bound.min) { ok = false; break; }
        if (bound.max != null && v > bound.max) { ok = false; break; }
      }
      if (ok && clause.hasTag && !(ending?.tags || []).includes(clause.hasTag)) ok = false;
      if (ok) cleared.add(clause.id);
    }
    (fence.mastery ||= {})[scenario.id] = [...cleared];
    if ((scenario.mastery || []).length && cleared.size >= scenario.mastery.length && !fence.boons?.[scenario.id]) {
      const frags = (scenario.lore || []).slice(0, 3).map((l) => l.id);
      (fence.boons ||= {})[scenario.id] = { fragments: frags, slots: { ...(ending?.facets || {}) } };
    }
    return fence;
  }

  return { createRun, availableMoves, matchIntent, applyMove, replay, evaluateEnding, checkMastery, endingSignature };
});
