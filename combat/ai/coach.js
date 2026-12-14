"use strict";
// Coached AI drills (Fight Tapes FT4, gemini-fight-tapes-coach-spec; Mala 2026-11-18 R-20261118-02; design calls R-20261202-20).
// Two terms the built-in AI scores beside its preview damage, and the reason lines that say why. Lazy-loaded by engine/ai.js
// like spirit/orders.js (no engine install); pure: it reads the state it is given and writes nothing.
//
//   shellCrack  A target whose first hit this round is eaten (Carapace: -3 potency; Dome Harmonic: that foe's first single-target
//               attack misses) is worth cracking with a cheap blow before the heavy one. The cheap opener gains, and the heavy blow
//               loses, the same amount: what the shell would eat of the heavy blow (Carapace rules.aiCoach.carapace; Dome Harmonic the
//               heavy blow's own potency). The AI acts on it only when it knows the shell: Observe revealed Carapace, the log shows
//               this unit (or its side's lessons window, LESSON.rounds) burned on it once, or the unit holds attentionToDetail or scout.
//               Reckless and impatient units keep firing heavy; they say so.
//   lockPivot   A defender that marked this unit (its Fixed foe) and holds a Fixed Gaze image, or burned this unit with the gaze or
//               Purple Litany before, meets this unit's ranged shot at it, or at an unwarded ally within 2 of it, whole, and the
//               shooter loses that technique's rhythm. The unit prefers another target, or closing inside rules.reactiveDefense.minRange.
//   weaknessSeen  No score: a reason line when the attack the unit picked is in the channel of a weakness its side revealed (the
//               real multiplier is already in the preview damage; R-20261202-20 item 1).
// Public cues only: no raw target traits are read except Carapace behind the knowledge gate above; no line names hidden information.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatAiCoach = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const R = (s) => s?.rules?.aiCoach || null;
  const memo = new WeakMap();
  const memoOf = (s, key, make) => { let m = memo.get(s); if (!m) memo.set(s, m = new Map()); if (!m.has(key)) m.set(key, make()); return m.get(key); };
  const foeOf = (s, a, cand, ctx) => {
    const t = Array.isArray(cand?.target) ? ctx.actorAt(s, cand.target[0], cand.target[1]) : null;
    return t && !t.defeated && !t.notArrived && t.side !== a.side && t.side !== "bystander" ? t : null;
  };
  const lessonsOf = (s, a, ctx) => memoOf(s, `ls:${a.id}`, () => ctx.lessons(s, a));
  // Dome Harmonic lets a blast through (class-runtime.js redirect): a field or area attack is not a single-target blow it can eat.
  const isBlast = (def) => !!def && (def.delivery === "field" || ["radius", "plus", "board", "cone"].includes(def.area?.shape));
  const isMelee = (def) => !def || def.delivery === "contact" || def.delivery === "self";

  // Is any drill in play on this board at all? One pass over the actors, so the scorer pays nothing on an ordinary fight.
  const live = (s, ctx) => memoOf(s, "live", () => Object.values(s.actors || {}).some((u) => !u.defeated && (ctx.hasTrait(u, "carapace") || u.status?.domeHarmonic || u.focus || u.focusSecond)));
  // ── the shell a target would eat now ──
  function shellOf(s, a, t, ctx) {
    if (ctx.hasTrait(t, "carapace") && t.carapaceRound !== s.round) return { kind: "carapace" };
    const dome = t.status?.domeHarmonic;
    if (dome && (dome.until == null || dome.until >= t.ownerTurns) && dome.echoed?.[a.id] !== s.round) return { kind: "dome" };
    return null;
  }
  // The gate: the AI acts on a shell only once it knows it.
  function knowsShell(s, a, t, shell, ctx) {
    if (ctx.hasTrait(a, "attentionToDetail") || ctx.hasTrait(a, "scout")) return true;
    if (lessonsOf(s, a, ctx).some((l) => l.cause === "shell" && l.target === t.id)) return true;
    if (shell.kind !== "carapace") return false;
    const known = ctx.knowledge(s, a, t.id), deck = s.insight?.decks?.[t.id];
    return !!(deck?.cards || []).some((c) => (known?.revealed || []).includes(c.id) && (c.trait || c.id) === "carapace");
  }

  // ── what a candidate is: a cheap opener, a heavy blow, or neither ──
  function read(s, a, cand, ctx) {
    if (cand.type !== "strike" && cand.type !== "gunShot" && cand.type !== "ability") return null;
    let def = null, m = null;
    if (cand.type === "ability") { def = ctx.ab(cand.ability); if (!def) return null; try { m = ctx.manifest(s, a, cand.ability); } catch { return null; } if (!m || m.effect !== "damage" || !(m.potency > 0)) return null; }
    else m = { potency: 0, cost: 0, tempoCost: s.rules?.actionCosts?.strike ?? 25, effect: "damage", strike: true };
    const heavy = !m.strike && (m.potency >= 12 || m.cost >= 5);
    const cheap = !heavy && (m.strike || m.cost === 0 || m.tempoCost <= 30);
    return heavy || cheap ? { role: heavy ? "heavy" : "cheap", potency: m.potency, tempoCost: m.tempoCost ?? 0, cost: m.cost ?? 0, def, blast: isBlast(def) } : null;
  }
  // Is there a cheap opener (or a heavy blow to follow it) this unit could really play at this target now?
  function haveRole(s, a, t, role, kind, ctx) {
    return memoOf(s, `${role}:${kind}:${a.id}:${t.id}`, () => {
      const at = [t.x, t.y], spent = role === "heavy" ? 25 : 0;
      if (role === "cheap" && ctx.apply(s, { type: "strike", actor: a.id, target: at }, { preview: true }).ok) return true;
      for (const row of ctx.availableAbilities(s, a.id)) {
        if (!row.affordable) continue;
        const r = read(s, a, { type: "ability", ability: row.id, target: at }, ctx);
        if (!r || r.role !== role || (kind === "dome" && r.blast) || (role === "heavy" && (a.tempo ?? 0) - spent < r.tempoCost)) continue;
        let legal = []; try { legal = ctx.targeting(s, a.id, row.id).legal || []; } catch { legal = []; }
        if (legal.some((x) => x.at[0] === at[0] && x.at[1] === at[1])) return true;
      }
      return false;
    });
  }
  const heavyBest = (s, a, t, kind, ctx) => memoOf(s, `hp:${kind}:${a.id}:${t.id}`, () => {
    let best = 0;
    for (const row of ctx.availableAbilities(s, a.id)) { if (!row.affordable) continue; const r = read(s, a, { type: "ability", ability: row.id, target: [t.x, t.y] }, ctx); if (r?.role === "heavy" && !(kind === "dome" && r.blast)) best = Math.max(best, r.potency); }
    return best;
  });

  // One reading of a candidate against a shell: { term, v, who } or null. `v` is signed (opener +, heavy -); 0 when the unit does not act on it.
  function shellRead(s, a, cand, ctx) {
    const cfg = R(s); if (!cfg || !live(s, ctx)) return null;
    const t = foeOf(s, a, cand, ctx); if (!t) return null;
    const shell = shellOf(s, a, t, ctx); if (!shell || !knowsShell(s, a, t, shell, ctx)) return null;
    const me = read(s, a, cand, ctx); if (!me || (shell.kind === "dome" && me.blast)) return null;
    if (me.role === "heavy" ? !haveRole(s, a, t, "cheap", shell.kind, ctx) : !haveRole(s, a, t, "heavy", shell.kind, ctx)) return null;   // no opener to play, or nothing heavy to follow it
    const magnitude = (shell.kind === "dome" ? heavyBest(s, a, t, shell.kind, ctx) : cfg.carapace) * (cfg.weight ?? 1);
    const stubborn = ctx.hasTrait(a, "reckless") || ctx.hasTrait(a, "impatient");
    return { term: me.role === "heavy" ? "shellIgnored" : "shellCrack", v: stubborn ? 0 : (me.role === "heavy" ? -magnitude : magnitude), stubborn, role: me.role, who: t.id, shell: shell.kind };
  }

  // ── the lock: a defender that has this unit Fixed and will answer its shot whole ──
  function locks(s, a, ctx) {
    return memoOf(s, `lock:${a.id}`, () => {
      const litany = lessonsOf(s, a, ctx).filter((l) => l.cause === "gaze" && l.ability === "purpleLitany").map((l) => l.target);   // Purple Litany needs no held image; Fixed Gaze rides on one (window.js:128), so a past burn by it is not enough
      return Object.values(s.actors).filter((d) => d.side !== a.side && !d.defeated && !d.notArrived && (d.reaction ?? 0) > 0 && (ctx.fixedFoes?.(s, d) || []).includes(a.id) && (d.status?.ward?.image || litany.includes(d.id)));
    });
  }
  const minRange = (s) => s.rules?.reactiveDefense?.minRange ?? 2;
  function lockRead(s, a, cand, ctx) {
    const cfg = R(s); if (!cfg || !live(s, ctx)) return null;
    const ds = locks(s, a, ctx); if (!ds.length) return null;
    if (cand.type === "move") {
      const to = cand.to; if (!Array.isArray(to)) return null;
      const near = ds.find((d) => ctx.dist(s, to[0], to[1], d.x, d.y) < minRange(s) && ctx.dist(s, a.x, a.y, d.x, d.y) >= minRange(s));   // a unit already inside the line gains nothing by shuffling inside it
      return near ? { term: "lockPivot", v: cfg.lockClose, who: near.id, how: "close" } : null;
    }
    if (cand.type !== "ability" && cand.type !== "strike") return null;
    const def = cand.type === "ability" ? ctx.ab(cand.ability) : null; if (cand.type === "strike" || isMelee(def)) return null;
    { let m = null; try { m = ctx.manifest(s, a, cand.ability); } catch { return null; } if (!m || m.effect !== "damage") return null; }   // the gaze answers attacks, not a debuff or a heal
    const t = Array.isArray(cand.target) ? ctx.actorAt(s, cand.target[0], cand.target[1]) : null; if (!t) return null;
    for (const d of ds) {
      const fed = t.id === d.id || (t.side === d.side && !t.status?.ward && ctx.dist(s, d.x, d.y, t.x, t.y) <= 2);
      if (fed && ctx.dist(s, a.x, a.y, d.x, d.y) >= minRange(s)) return { term: "lockFeed", v: -cfg.lockFeed, who: d.id, how: "feed" };
    }
    return null;
  }

  // ── a revealed weakness the picked attack uses: a line only, no score ──
  function weaknessRead(s, a, cand, ctx) {
    if (cand.type !== "ability") return null;
    const t = foeOf(s, a, cand, ctx); if (!t) return null;
    let type = null; try { type = ctx.manifest(s, a, cand.ability)?.damageType; } catch { return null; }
    if (!type) return null;
    const known = ctx.knowledge(s, a, t.id), deck = s.insight?.decks?.[t.id];
    const hit = (deck?.cards || []).find((c) => c.kind === "weakness" && c.channel === type && (known?.revealed || []).includes(c.id));
    return hit ? { term: "weaknessSeen", v: 1, who: t.id } : null;
  }

  // Has the shell been shown to the player? Dome Harmonic is a status on the board; Carapace is shown once it has turned a hit this match,
  // once the player's own Observe revealed it, or when it is the player's own unit. The unit's gate (a trait) is not a cue the player can read.
  function shownShell(s, t, shell) {
    if (shell.kind === "dome" || t.side === "player") return true;
    if ((s.log || []).some((e) => e.kind === "damage" && e.target === t.id && (e.why || []).some((w) => /Carapace turns the first hit/.test(w)))) return true;
    const known = s.insight?.knowledge?.player?.[t.id], deck = s.insight?.decks?.[t.id];
    return !!(deck?.cards || []).some((c) => (known?.revealed || []).includes(c.id) && (c.trait || c.id) === "carapace");
  }
  // The score the AI adds beside its preview damage (0 when no drill applies).
  function value(s, a, cand, ctx) {
    const r = shellRead(s, a, cand, ctx) || lockRead(s, a, cand, ctx);
    return r ? r.v : 0;
  }
  // The reason line's candidate: the term that drove the pick, named only by a public cue. null says nothing.
  function reasonOf(s, a, cand, ctx) {
    const r = shellRead(s, a, cand, ctx);
    if (r && (r.term === "shellCrack" ? r.v > 0 : r.stubborn) && shownShell(s, s.actors[r.who], { kind: r.shell })) return r;
    const l = lockRead(s, a, cand, ctx); if (l && l.how === "close") return l;
    return weaknessRead(s, a, cand, ctx);
  }
  const TEXT = {
    shellCrack: (a, x) => `${a.name} tests ${x.name}'s shell with a light blow first.`,
    shellIgnored: (a, x) => `${a.name} swings heavy at ${x.name}'s shell regardless.`,
    lockPivot: (a, x) => `${a.name} closes in under ${x.name}'s gaze.`,
    weaknessSeen: (a, x) => `${a.name} presses the weakness seen in ${x.name}.`,
  };
  // The lesson rows lessonsOf adds to the log scan: a burn on a shell, a burn on a gaze.
  function lessonOf(e, a) {
    if (e.kind === "damage" && e.actor === a.id && e.target && (e.why || []).some((w) => /Carapace turns the first hit/.test(w))) return { cause: "shell", target: e.target, shell: "carapace" };
    if (e.kind === "effect" && e.target === a.id && e.actor && /lands on an echo/.test(e.text || "")) return { cause: "shell", target: e.actor, shell: "dome" };
    if (e.kind === "respond" && e.primed && e.target === a.id && e.actor && /^(fixedGaze|purpleLitany)$/.test(e.ability || "")) return { cause: "gaze", target: e.actor, ability: e.ability };
    return null;
  }
  // The decision starts: forget what was read of this state object (a test or a tool may change a state between two decisions).
  const reset = (s) => { memo.delete(s); };
  return { value, reasonOf, shellRead, lockRead, weaknessRead, lessonOf, TEXT, shellOf, knowsShell, reset };
});
