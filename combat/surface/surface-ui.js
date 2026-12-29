"use strict";
// Forum S2: the surface screen (spec cursor-forum-spec, FORUM.md sections 3 to 5). A face-to-face panel over the real
// battle: the two sides' art, plates, one distance line and a short menu read from the S1 kernel (surface.js). It applies
// nothing itself: every pick is an ordinary action handed to the battle screen's act(), so the log, the close-ups, the
// responses and the finish are the map's own. Open the map is one way for the rest of the battle (R-20261110-15).
// The battle screen (ui.js) mounts it with one call and asks it to draw on every render (CONVENTIONS C10).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./surface.js"), require("./surface-map.js"), require("./surface-parts.js"));
  else root.ConceptCombatSurfaceUI = factory(root.ConceptCombatSurface, root.ConceptCombatSurfaceMap, root.ConceptCombatSurfaceParts);
})(typeof self !== "undefined" ? self : this, function (SF, SM, SP) {
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  // FM2 (claude-forum-mobile-spec): phone flavor gates. Tests set data-flavor themselves.
  const LONG_MS = 500, MOVE_PX = 10;
  const flavorOn = () => typeof document !== "undefined"
    && document.documentElement?.getAttribute("data-flavor") === "forum-mobile";
  // Surface ability rows carry no help string (menuHelp lives in ui.js). Content record fields only.
  const abilityHelp = (id) => {
    const g = typeof globalThis !== "undefined" ? globalThis : {};
    const C = g.ConceptCombatContent || g.C || null;
    const def = C?.abilities?.[id];
    if (!def) return "";
    return String(def.mechanism || def.description || def.reveal || "").trim();
  };

  // ── the Redux test's field (Decision 2, R-20261110-17): open ground, one foe, no weather, wild creatures or objects ──
  // All turf: no water (ducks, porgy, kraken), no objects (termites, caterpillars, plants), no rubble (creeper) and no
  // archetype (every biome rule: pig, dog, moa, sasquatch, chicken). No event schedule, so no weather roll (engine create).
  const FIELD_ROWS = 5, FIELD_COLS = 9;
  function openGround() {
    return { name: "Open ground", map: Array.from({ length: FIELD_ROWS }, () => ",".repeat(FIELD_COLS)), objects: [], note: "Forum: open ground, nothing else on the field" };
  }
  // Forum S3, "Open the Plane" (R-20261111-03): a save's first Forum fight. The same turf with a wall line across the middle
  // and a gap on the bottom row, so the fight can always be finished. From the far sides every technique that needs a foe
  // reads Out of range, and Advance stops at the wall: the stage cannot show the way round; the small map can.
  const PLANE_WALL_X = 5;
  function planeField() {
    return { name: "Open the Plane", objects: [], note: "Forum S3: a wall line with a gap on the bottom row",
      map: Array.from({ length: FIELD_ROWS }, (_, y) => (y === FIELD_ROWS - 1 ? ",".repeat(FIELD_COLS) : ",".repeat(PLANE_WALL_X) + "#" + ",".repeat(FIELD_COLS - PLANE_WALL_X - 1))) };
  }
  const TEACH_HINT = "The stage hides the ground. When nothing reads In range, press the small map: it shows the wall and the way round. A technique aimed at the ground opens it too.";
  // The foes a random encounter draws from (engine.js randomEncounterOptions' roster, same filter), minus the player's class.
  function foeRoster(C, mainCharacter) {
    return Object.entries(C.characters).filter(([id, ch]) => id !== "warden" && id !== "police_officer" && id !== mainCharacter
      && !ch.permanentAlly && !ch.randomEventOnly && !ch.playerOnly && Array.isArray(ch.configs)).map(([id]) => id).sort();
  }
  // The battle options a Forum start lays over the screen's own (ui.js start merges them last).
  function forumSetup(C, seed, mainCharacter, { teach = false } = {}) {
    const roster = foeRoster(C, mainCharacter), foe = roster[(seed >>> 0) % roster.length];
    const at = teach ? [[1, 1], [FIELD_COLS - 1, 1]] : [[1, 2], [7, 2]];
    return {
      title: teach ? "Forum · Open the Plane" : "Forum", seed: seed >>> 0, startingActor: "player", ...(teach ? { fixedInitiative: true } : {}), randomizeNPCs: true, mode: "classic",
      participants: [{ id: "player", character: "warden", side: "player", at: at[0] }, { id: "forum-foe", character: foe, side: "enemy", at: at[1] }],
      arenaData: teach ? planeField() : openGround(), initialWild: [], randomEventSchedule: [],
      tourist: false, kaiba: false,   // randomizeNPCs would let a Tourist (one seed in five) or Kaiba (15%) walk on (engine create)
      faceToFace: true,   // no line that needs the map is drawn until the map is opened (ui.js openMap)
      pickups: false,   // no field pickups: the surface never shows them (R-20261111-04)
    };
  }

  const distanceLine = (d) => (d <= 1 ? "side by side" : `${d} tiles apart`);
  const OPEN_ASK = "Open the map? You can't come back to this view in this battle.";
  // While a scene, a narration or the foe holds the fight: the foe's name when it is the foe deciding, else a plain wait.
  const busyLine = (s, d, id) => (s.outcome ? "" : d && d.actor !== id && s.actors[d.actor] ? `${s.actors[d.actor].name} is acting…` : "…");

  // ── FS2 the action, as data (muse-forum-stage-spec T2, T3, T8) ──
  // The battle screen's own scenes (ui.js closeupScenes and boonScenes) play here instead of in the pop-up, on the same clock.
  // Only these kinds: a dream, a talk, a lesson or an event keeps its own window. Every number is the scene's, which is the engine's.
  const ACT = { cast: 300, hit: 850, back: 1250, vacate: 0, land: 1100 };
  const stages = (scene) => !!scene?.source && (scene.kind === "dodge" ? !!scene.dodger : (!scene.kind || scene.kind === "boon") && !!scene.targets?.length);
  // Who closes in: a strike (poses.js route calls it "punch") from the next tile. A shot or a cast is made from where they stand, next tile or not.
  const runsIn = (scene) => !!scene.melee && scene.kind !== "boon" && scene.pose === "punch";
  // What everyone in a scene is doing at `phase` ms: { id: { pose, moves: [class], number } }. `still` (reduced motion): poses and numbers, no movement.
  function actionAt(scene, phase, still = false, again = () => false) {
    const T = { ...ACT, cast: scene.timeline?.attack ?? ACT.cast, hit: scene.timeline?.miss ?? ACT.hit, ...(scene.kind === "dodge" ? { vacate: scene.timeline?.vacate ?? 0, land: scene.timeline?.land ?? ACT.land } : {}) };
    const out = {}, put = (id, pose, move, number = null) => { out[id] = { pose, moves: !still && move ? [move] : [], number }; };
    const run = runsIn(scene), hit = phase >= T.hit, src = scene.source;
    put(src.id, !still && run && phase < T.cast ? "walk" : phase < T.back ? (phase >= T.cast || still ? scene.pose || "idle" : "idle") : "idle", run && phase < T.back ? "is-in" : null);
    if (scene.kind === "dodge") {
      const d = scene.dodger.before.id;
      put(d, phase >= T.vacate && phase < T.land ? "dodge" : "idle", phase >= T.vacate && phase < T.back ? "is-aside" : null, hit ? { text: "✕ Miss", kind: "miss" } : null);
      return out;
    }
    for (const t of scene.targets || []) {
      const id = t.before.id;
      if (scene.kind === "boon") { const n = hit ? { text: t.lf > 0 ? `+${t.lf}` : t.ward > 0 ? `Ward +${t.ward}` : (t.gained || [])[0] || "", kind: "good" } : null; if (out[id]) out[id].number = n; else put(id, "idle", null, n); continue; }
      const guarding = !!(t.before.status?.guard || t.after.status?.guard), taken = t.amount > 0;
      if (!hit) { put(id, "idle"); continue; }
      const number = taken ? { text: `−${Math.round(t.amount)}`, kind: "hit" } : t.warded ? { text: `WARD −${Math.round(t.warded)}`, kind: "ward" } : { text: "0", kind: "miss" };
      if (t.after.defeated && !again(id)) put(id, "knocked-out", "is-down", number);
      else put(id, guarding && taken ? "block" : taken ? "flinch" : "idle", taken && phase < T.back ? "is-shaken" : null, number);
    }
    return out;
  }
  // The battle as the scene has shown it so far: before the blow lands its target still stands at full strength, and a fallen
  // fighter keeps their place and card until the scene ends (the engine has settled the whole action before the first frame).
  // Two blows in one action carry the same before and after, so each takes its own share here and only the last one can fell them.
  const change = (scene, t) => (scene.kind === "boon" ? t.lf || 0 : -(t.amount || 0));
  const hitAgain = (scenes, index, id) => scenes.slice(index + 1).some((sc) => stages(sc) && (sc.targets || []).some((t) => t.before.id === id));
  function shownState(s, scenes, index, phase) {
    if (!scenes?.[index]) return s;
    const actors = { ...s.actors }, seen = {};
    scenes.forEach((sc, i) => { if (stages(sc)) for (const t of sc.targets || []) {
      const u = (seen[t.before.id] ||= { before: t.before, lf: t.before.lf, left: 0 });
      if (i < index || (i === index && phase >= ACT.hit)) { u.lf += change(sc, t); u.after = t.after; } else u.left++;
    } });
    for (const [id, u] of Object.entries(seen)) if (actors[id]) actors[id] = u.left ? { ...u.before, lf: Math.max(0, Math.min(u.before.maxLF || Infinity, u.lf)) } : { ...u.after, defeated: false };
    return { ...s, actors };
  }
  // Everyone keeps the size the map draws them at (ui/sprites.js SPRITE_SCALE), alone or in a group (Mala, 2026-12-23). The stage fits one and a half
  // people: with someone taller in the fight everybody is drawn smaller by the same amount, so a dragon is still three times a person.
  const TALLEST = 1.5;
  function sizesOf(s, scale) {
    const all = Object.values(s.actors).filter((u) => !u.defeated && !u.notArrived).map(scale), fit = Math.min(1, TALLEST / Math.max(1, ...all));
    return (u) => scale(u) * fit;
  }
  // Who stands on each side during a scene: the one acting, then up to three they reach. A side the scene leaves empty keeps its fighter.
  function castOf(s, scene, id) {
    const mine = s.actors[id]?.side, out = { left: [], right: [] };
    for (const u of [scene.source, ...(scene.dodger ? [scene.dodger.before] : []), ...(scene.targets || []).slice(0, 3).map((t) => t.before)]) {
      const list = u.side === mine ? out.left : out.right; if (!list.some((x) => x.id === u.id)) list.push(u);
    }
    return out;
  }

  // The painted place behind a fight (art: sprites/forum-stage). The battle's seed picks the place and its own clock the light; nothing is rolled.
  const PLACES = ["terraces", "town", "lab", "shore"], DUSK_ROUNDS = 2;
  function backdropFor(s) {
    const T = s.rules?.time, clock = s.time; let light = "day";
    if (T && clock?.phase === "night") light = "night";
    else if (T && clock) {
      const cycle = T.dayLength + T.nightLength, at = (((s.round - 1 - (clock.startPhase === "night" ? T.nightLength : 0)) % cycle) + cycle) % cycle;
      if (at < T.dayLength && at >= T.dayLength - DUSK_ROUNDS) light = "dusk";
    }
    return `${PLACES[(s.seed >>> 0) % PLACES.length]}-${light}`;
  }

  // FS1 the stage, as data (presentation only: reads the engine, prices and rolls nothing).
  // A painted backdrop with ground, one big fighter a side, a plate for everyone in
  // the fight (yours in the left corner, foes in the right), and a turn strip reading s.order. No stamina, cooldown or damage copies.
  function stageFor(E, s, id) {
    const me = s.actors[id], d = E.decider(s);
    const foes = Object.values(s.actors).filter((u) => u.id !== id && u.side !== me.side && u.side !== "bystander" && !u.defeated && !u.notArrived);
    const allies = Object.values(s.actors).filter((u) => u.id !== id && u.side === me.side && !u.defeated && !u.notArrived);
    const fighter = (u) => ({ id: u.id, name: u.name, side: u.side, big: true });
    const plate = (u, corner) => ({ id: u.id, name: u.name, side: u.side, corner,
      lf: u.lf, maxLF: u.maxLF, pf: u.pf, maxPF: u.maxPF,
      statuses: Object.keys(u.status || {}).filter((k) => u.status[k]), defeated: !!u.defeated });
    const order = Array.isArray(s.order) ? s.order.filter((x) => s.actors[x] && !s.actors[x].defeated && !s.actors[x].notArrived) : [id].concat(foes.map((f) => f.id));
    const up = (x) => x && s.actors[x] && !s.actors[x].defeated, holder = s.order?.[s.turnIndex], turnId = up(holder) ? holder : d && up(d.actor) ? d.actor : id;   // whose turn it is, also while the other one answers
    return {
      backdrop: backdropFor(s), ground: true,
      fighters: [fighter(me)].concat(foes.slice(0, 1).map(fighter)),
      plates: [plate(me, "left")].concat(allies.map((u) => plate(u, "left"))).concat(foes.map((u) => plate(u, "right"))),
      strip: order.map((x) => ({ id: x, name: s.actors[x].name, now: x === turnId })),
      portrait: { id: turnId, name: s.actors[turnId].name },
    };
  }
  // The stage as markup, from the stage view plus renderer callbacks (no DOM):
  // the camp opens the same stage later with a place, two people and optional
  // plates. stageHtml IS the page the tests watch — remove the backdrop, the
  // ground, a corner, the order or the portrait and its test goes red.
  function stageHtml(st, { plate = () => "", mine = "", foe = "", gap = "", portrait = () => "", order = true, map = "" } = {}) {
    const painted = st.backdrop && st.backdrop !== "plain";
    return `<div class="cc-surface-backdrop" data-backdrop="${esc(st.backdrop || "plain")}"${painted ? ` style="background-image:url('combat/sprites/forum-stage/${esc(st.backdrop)}.png')"` : ""}></div>`
      + `<div class="cc-surface-ground${painted ? " is-painted" : ""}"></div>`
      + (st.tint ? st.tint.sides.map((c) => `<div class="cc-surface-tint is-${c}" style="--tint:${esc(st.tint.color)}"></div>`).join("") : "")
      + (st.plates.length ? `<div class="cc-surface-plates">${["left", "right"].map((c) => `<div class="cc-surface-corner is-${c}">${st.plates.filter((p) => p.corner === c).map((p) => plate(p)).join("")}</div>`).join("")}</div>` : "") + map
      + `<div class="cc-surface-side">${mine}</div>`
      + `<div class="cc-surface-gap">${gap}${st.portrait ? portrait(st.portrait) : ""}</div>`
      + `<div class="cc-surface-side is-foe">${foe}</div>`
      + (order && st.strip.length ? `<div class="cc-surface-stage-order" data-stage-order>${st.strip.map((t) => `<span data-stage-who="${esc(t.id)}"${t.now ? ' class="is-now" aria-current="true"' : ""}>${esc(t.name)}</span>`).join("")}</div>` : "");
  }

  // FS3: the ability row. Five cards, the ones you can use first, and everything else behind one press. It counts cards, not pixels.
  const ROW = 5, STATES = ["Ready", "Out of range", "Can't pay", "Not now"];
  const isReady = (a) => a.signifier === "Ready" || a.signifier === "In range";   // "In range" is the kernel's usable targeted state
  const rankOf = (a) => (isReady(a) ? 0 : STATES.indexOf(a.signifier));
  // `keep`: the order the row last had, so the cards stay where they were while a foe's attack waits for an answer.
  function rowFor(abilities, keep = null) {
    const at = (a) => { const i = keep ? keep.indexOf(a.id) : -1; return i < 0 ? abilities.length : i; };
    const all = keep ? [...abilities].sort((a, b) => at(a) - at(b)) : [...abilities].sort((a, b) => rankOf(a) - rankOf(b));
    return { five: all.slice(0, ROW), rest: all.slice(ROW) };
  }

  // What the screen shows, as data (the DOM is drawn from this alone, so Node tests read the same words the player does).
  function viewFor(E, s, id, { busy = false } = {}) {
    const me = s.actors[id], d = E.decider(s);
    const foes = Object.values(s.actors).filter((u) => u.side !== me.side && u.side !== "bystander" && !u.defeated && !u.notArrived);
    const allies = Object.values(s.actors).filter((u) => u.id !== id && u.side === me.side && !u.defeated && !u.notArrived);   // a summon or ally on the player's side gets its plate too (FORUM.md section 3)
    const plate = (u) => ({ id: u.id, name: u.name, side: u.side, lf: u.lf, maxLF: globalThis.ConceptCombatInjury?.capOf(s, u) ?? u.maxLF, pf: u.pf, maxPF: u.maxPF, ap: d && d.kind === "turn" && d.actor === u.id ? u.tempo : null, apMax: d && d.kind === "turn" && d.actor === u.id ? u.tempoCapacity : null,   // AP shows on the plate of the unit whose turn it is (off its turn it read "AP 0/100": tempoCapacity is not reset; Ratline AD note on S2)
     
      statuses: Object.keys(u.status || {}).filter((k) => u.status[k]), defeated: !!u.defeated });
    // A player still answers their own verdict while steering their soul (ui.js isAi and courtView).
    const answering = d?.kind === "judgment" && me.soulOf === "player" ? "player" : id;
    const surface = !s.outcome && !busy && d && d.actor === answering ? (d.kind === "mind" || d.kind === "bout" ? { kind: d.kind } : SF.surfaceFor(E, s, answering)) : null;
    if (surface?.kind === "response") surface.cards = E.availableAbilities(s, id).map((a) => ({ id: a.id, name: a.m.name, apCost: a.m.tempoCost, pfCost: a.m.cost }));   // FS2: the ability cards stay in place under the answers
    const near = surface?.kind === "turn" && surface.foe ? surface.distance : foes.length ? Math.min(...foes.map((f) => E.geometry.dist(s, me.x, me.y, f.x, f.y))) : 0;
    const distance = foes.length ? distanceLine(near) : "";
    return {
      mine: plate(me), allies: allies.map(plate), foes: foes.map(plate), distance,
      whose: s.outcome ? "" : surface ? (surface.kind === "response" ? "Respond" : surface.kind === "mind" ? "An argument" : surface.kind === "bout" ? "Your pick" : surface.kind === "question" ? "Your answer" : "Your turn") : busyLine(s, d, id),
      surface, ask: OPEN_ASK,
    };
  }

  // ── the panel ──
  // deps: { E, state(), controlledId(s), act(action), openMap(), busy(), sprite(unit) -> html, flip(key, facingRight) -> bool, teach, scale(unit) -> the map's size for them,
  //         pose(img, unit, pose, ability) -> height against idle, skip() }
  function mount(main, deps) {
    const cc = main.closest(".cc") || main;
    const el = document.createElement("section");
    el.className = "cc-surface"; el.id = "ccSurface"; el.setAttribute("aria-label", "Forum: face to face");
    main.insertBefore(el, main.querySelector(".cc-arena"));
    cc.classList.add("cc-surface-on");
    let picking = null, asking = false, shown = true;
    let sizeNow = () => 1;
    let playing = null, menuTall = 0;   // FS2: { scenes, index, still, phase } while an action plays
    let build = null;   // FS4b: { ability, picked } while a technique is put together from its parts (surface-parts.js)
    let map = null;   // the large map while it is open: { pick, cursor } as "x,y", and { aim } with a technique's id while aiming it at the ground
    let more = false, said = null, rowOrder = null;   // FS3: the rest of the row is open; the card being read; the row's order on your last turn
    let pressTimer = null, pressOrigin = null, suppressTarget = null, detailEl = null;

    const apText = (n) => (n == null ? "" : `<small>${n} AP</small>`);
    // Beside the cards: you while you choose (an answer too), else whose turn it is. Their face where there is one, else their picture.
    const portraitHtml = (u) => {
      if (!u) return "";
      const face = globalThis.ConceptCombatUiSprites?.portraitSource?.(u, "neutral");
      return `<span class="cc-surface-portrait" data-portrait="${esc(u.id)}"><span class="cc-surface-face">${face?.isFace ? `<img alt="" src="${esc(face.src)}">` : deps.sprite(u)}</span><b>${esc(u.name)}</b></span>`;
    };
    const stagePlate = (p, corner) => `<div class="cc-surface-plate${p.defeated ? " is-down" : ""}" data-plate="${esc(p.id)}" data-corner="${corner}"><b>${esc(p.name)}</b>
      <span class="cc-surface-bar"><i style="width:${Math.max(0, Math.min(100, Math.round(100 * p.lf / (p.maxLF || 1))))}%"></i></span>
      <span class="cc-surface-stats"><span>LF <b data-lf>${p.lf}</b>/${p.maxLF}</span><span>ΦF ${p.pf}/${p.maxPF}</span>${p.ap != null ? `<span>AP ${p.ap}/${p.apMax}</span>` : ""}</span>
      ${p.statuses.length ? `<span class="cc-surface-status">${p.statuses.map(esc).join(" · ")}</span>` : ""}</div>`;
    const figure = (u, right) => `<div class="cc-surface-figure is-big ${right ? "is-mine" : "is-foe"}" data-figure="${esc(u.id)}" style="--scale:${+sizeNow(u).toFixed(3)}">${deps.sprite(u)}<i class="cc-surface-shadow"></i></div>`;
    const btn = (attrs, label, extra = "", disabled = false) => `<button type="button" ${attrs}${disabled ? " disabled" : ""}>${label}${extra}</button>`;
    const costText = (a) => [a.apCost == null ? "" : `${a.apCost} AP`, a.pfCost ? `${a.pfCost} ΦF` : ""].filter(Boolean).join(" · ");
    // A card: the name, its state, what it costs and the picture strip the map's panel shows. One you can't use is dim but still takes the focus, so it can be read.
    const card = (a, waits) => {
      const def = globalThis.ConceptCombatContent?.abilities?.[a.id], art = globalThis.ConceptCombatFXSprites?.stripFor(def), color = globalThis.ConceptCombatContent?.concepts?.[def?.concepts?.[0]]?.color;
      const usable = !waits && (a.targets.length > 0 || a.ground || a.parts), phone = flavorOn() && !waits;
      return btn(`class="cc-surface-card${phone && isReady(a) ? " is-lit" : ""}" data-card="${esc(a.id)}"${color ? ` style="--concept:${esc(color)}"` : ""} aria-describedby="ccSurfaceSay"${usable ? "" : ' aria-disabled="true"'}${waits ? "" : ` data-surface="ability" data-ability="${esc(a.id)}" data-signifier="${esc(a.signifier)}"`}${phone ? ` data-targets="${esc(a.targets.map((t) => t.unitId).join(","))}"` : ""}`,
        `<span class="cc-surface-card-name">${esc(a.name)}</span>`,
        `<i class="cc-surface-card-art">${art ? `<img alt="" src="combat/sprites/${esc(art)}.png">` : ""}</i>${waits ? "" : `<small class="cc-surface-sig is-${esc(a.signifier.toLowerCase().replace(/[^a-z]+/g, "-"))}">${esc(a.signifier)}</small>`}<small>${esc(costText(a))}</small>`);
    };
    const sayHtml = (a) => (a ? `<b>${esc(a.name)}</b> ${esc(abilityHelp(a.id))}${a.why ? ` ${esc(a.why)}` : ""}` : "");
    const sayBox = (a) => `<p class="cc-surface-say" id="ccSurfaceSay" data-say="${esc(a?.id || "")}">${sayHtml(a)}</p>`;
    function rowHtml(abilities, waits = false) {
      const { five, rest } = rowFor(abilities, waits ? rowOrder || abilities.map((a) => a.id) : null);
      if (!waits) rowOrder = [...five, ...rest].map((a) => a.id);
      if (!rest.length) more = false;
      const shown = more ? rest : five, turn = (label, n) => btn(`class="cc-surface-more" data-surface="more" aria-expanded="${more}"`, label, `<small>${n}</small>`);
      const row = (name, list, open, label, n) => `<div class="cc-surface-list cc-surface-row" data-row="${name}"${waits ? " data-cards-wait" : ""}${open ? "" : " hidden"}>${list.map((a) => card(a, waits)).join("")}${rest.length ? turn(label, n) : ""}</div>`;
      return row("five", five, !more, "More", rest.length) + (rest.length ? row("rest", rest, more, "Back", five.length) : "") + sayBox(shown.find((a) => a.id === said) || shown[0]);
    }
    // Reading a card changes the one box and nothing else: a redraw would take the button from under the finger.
    function wireRow(v) {
      const all = v.surface?.abilities || v.surface?.cards || [], box = el.querySelector("[data-say]"); if (!box) return;
      el.querySelectorAll("[data-card]").forEach((b) => {
        const read = () => { const a = all.find((x) => x.id === b.dataset.card); if (a) { said = a.id; box.dataset.say = a.id; box.innerHTML = sayHtml(a); box.scrollTop = 0; } };
        for (const k of ["pointerenter", "pointerdown", "focus"]) b.addEventListener(k, read);
      });
    }
    const stripHtml = (v) => {
      const foe = v.foes[0];
      const ap = v.mine.ap == null ? "" : String(v.mine.ap);
      return `<div class="cc-surface-strip" data-status-strip>
        <span data-strip-whose>${esc(v.whose)}</span>
        <span>LF <b data-strip-lf>${v.mine.lf}</b></span>
        <span>AP <b data-strip-ap>${esc(ap)}</b></span>
        <span>Foe LF <b data-strip-foe-lf>${foe ? foe.lf : ""}</b></span>
        <span data-strip-distance>${esc(v.distance)}</span>
      </div>`;
    };
    const moveBringsReady = (s, id, move) => {
      if (!move?.action || !deps.E?.preview) return false;
      let pv;
      try { pv = deps.E.preview(s, move.action); } catch (_) { return false; }
      if (!pv?.ok || !pv.state || pv.state.outcome) return false;
      const d = deps.E.decider(pv.state);
      if (!d || d.kind !== "turn" || d.actor !== id) return false;
      const next = SF.surfaceFor(deps.E, pv.state, id);
      return !!(next && next.kind === "turn" && (next.abilities || []).some(isReady));
    };
    const rangeHint = (s, id, m) => {
      if (!flavorOn() || deps.teach || !m || m.kind !== "turn") return "";
      if ((m.abilities || []).some(isReady)) return "";
      if (moveBringsReady(s, id, m.advance)) return `<p class="cc-surface-hint" data-range-hint>Advance brings one into range.</p>`;
      if (moveBringsReady(s, id, m.withdraw)) return `<p class="cc-surface-hint" data-range-hint>Withdraw brings one into range.</p>`;
      return "";
    };

    // A verdict can interrupt a response. The same sentences and prices appear here as in the courtroom.
    const verdicts = (s) => globalThis.ConceptCombatCourtroomUI.judgmentActions(s.trial.t);
    const judgmentPanel = {
      html(s) {
        return '<div class="cc-title">Guilty verdict</div>' + verdicts(s).map((a) =>
          btn(`data-verdict="${a.move}"`, esc(a.name), `<small>${esc(a.price)}</small>`)).join("");
      },
      wire(q, s, answer) {
        const trial = s.trial, actor = trial.accusedId;
        q.querySelectorAll("[data-verdict]").forEach((b) => {
          b.onclick = () => {
            if (suppressTarget === b) { suppressTarget = null; return; }
            const now = deps.state();
            if (!el.contains(b) || now?.trial !== trial || !trial.awaitingJudgment) return;
            const d = deps.E.decider(now);
            if (d?.kind === "judgment" && d.actor === actor) answer({ type: "trialJudgment", actor, move: b.dataset.verdict });
          };
        });
      },
    };
    // A question with a panel of its own shows that panel in the menu, words and buttons both (html, wire and sometimes detail: what each choice does).
    const questionPanel = (asks) => ({ judgment: judgmentPanel, banquet: globalThis.ConceptCombatBanquetPanel, answer: globalThis.ConceptCombatTandemAnswerPanel })[asks];

    function menuHtml(v) {
      const m = v.surface;
      if (asking) return `<div class="cc-surface-ask" role="alertdialog" aria-label="Open the map"><p>${esc(v.ask)}</p>
        ${btn('data-surface="open-yes" class="is-go"', "Open the map")}${btn('data-surface="open-no"', "Stay here")}</div>`;
      if (playing) return `<div class="cc-surface-list cc-surface-playing"><p class="cc-surface-wait" data-playing>${esc(sceneOf().name)}</p>${btn('data-surface="skip" title="Skip the rest of this action (Escape)"', "Skip ›")}</div>`;
      if (!m) return `<p class="cc-surface-wait">${esc(v.whose)}</p>`;
      const openNote = flavorOn() ? '<span class="cc-surface-open-note">best on a bigger screen</span>' : "";
      const open = btn('data-surface="open" class="cc-surface-open"', "Open the map", `<small>full control, one way</small>${openNote}`);
      if (m.kind === "mind") return `<p class="cc-surface-wait">An argument: answer it in its own window.</p>${open}`;
      if (m.horns) return `<div class="cc-surface-list cc-surface-answer" role="group" aria-label="Respond"><p class="cc-surface-wait">${esc(m.by)}: take one way out.</p>
        ${m.horns.map((h, i) => btn(`data-surface="r-horn" data-i="${i}"`, esc(globalThis.ConceptCombatHornPanel.label(h.horn)))).join("")}</div>${open}`;
      if (m.kind === "bout") return `<p class="cc-surface-wait">A Sumo Match: pick your move in its own window.</p>${open}`;
      if (m.kind === "question") {
        const P = questionPanel(m.asks), s = deps.state();
        return P ? `<div class="cc-surface-question" data-question="${esc(m.asks)}"><div class="cc-surface-list">${P.html(s, { esc })}${open}</div>${P.detail ? `<div class="cc-surface-terms">${P.detail(s, { esc })}</div>` : ""}</div>`
          : `<p class="cc-surface-wait">The fight waits for your answer. Open the map to give it.</p>${open}`;
      }
      if (m.kind === "response") return `<div class="cc-surface-list cc-surface-answer" role="group" aria-label="Respond">
        ${m.guard ? (m.guard.quick ? btn('data-surface="r-guard"', "Quick Guard", `<small>×${m.guard.quick} damage</small>`) : btn('data-surface="r-guard"', "Guard")) : ""}${m.dodge ? btn('data-surface="r-dodge"', "Dodge", apText(m.dodge.apCost)) : ""}
        ${btn('data-surface="r-take"', "Take it")}</div>
        ${rowHtml(m.cards, true)}${open}`;
      if (picking) {
        const a = m.abilities.find((x) => x.id === picking);
        if (a) return `<div class="cc-surface-list"><p class="cc-surface-wait">${esc(a.name)}: on whom?</p>
          ${a.targets.map((t, i) => btn(`data-surface="target" data-i="${i}"`, esc(t.name))).join("")}${btn('data-surface="back"', "Back")}</div>${sayBox(a)}`;
        picking = null;
      }
      if (build) {
        const a = m.abilities.find((x) => x.id === build.ability), ask = build.step;
        return `<div class="cc-surface-list cc-surface-parts" role="group" aria-label="${esc(`${a.name}. ${ask.ask}`)}"><p class="cc-surface-wait" data-parts-ask aria-live="polite"><b>${esc(a.name)}</b> ${esc(ask.ask)}</p>
          ${(ask.options || []).map((o, i) => btn(`data-surface="part" data-i="${i}"${o.action ? ' class="is-go"' : ""}`, esc(o.label), o.note ? `<small>${esc(o.note)}</small>` : "")).join("")}${btn('data-surface="part-back"', "Back")}</div>${sayBox(a)}`;
      }
      return `${rowHtml(m.abilities)}${m.line?.options.length ? `<div class="cc-surface-list" data-held-line>${m.line.options.map((o, i) => btn(`data-surface="line" data-i="${i}"`, esc(o.label), o.note ? `<small>${esc(o.note)}</small>` : "")).join("")}</div>` : ""}
        <div class="cc-surface-list cc-surface-moves">
        ${m.advance ? btn('data-surface="advance"', "Advance", apText(m.advance.apCost)) : ""}${m.withdraw ? btn('data-surface="withdraw"', "Withdraw", apText(m.withdraw.apCost)) : ""}
        ${m.jackIn ? btn('data-surface="jackIn"', "Jack In", apText(m.jackIn.apCost)) : ""}
        ${m.guard ? btn('data-surface="guard"', "Guard", apText(m.guard.apCost)) : ""}${m.end ? btn('data-surface="end"', "End turn") : ""}${open}</div>`;
    }

    const sceneOf = () => playing.scenes[playing.index];
    // One frame of the action, on the figures already drawn: pose, movement, the number over the target and the cards' life.
    function frame() {
      const scene = sceneOf(), acts = actionAt(scene, playing.phase, playing.still, (id) => hitAgain(playing.scenes, playing.index, id)), units = new Map([scene.source, scene.dodger?.before, ...(scene.targets || []).map((t) => t.before)].filter(Boolean).map((u) => [u.id, u]));
      el.querySelectorAll(".cc-surface-tint").forEach((x) => x.classList.toggle("is-lit", playing.still || playing.phase >= ACT.cast));
      el.querySelectorAll("[data-figure]").forEach((fig) => {
        const a = acts[fig.dataset.figure], u = units.get(fig.dataset.figure); if (!a || !u) return;
        const img = fig.querySelector("img"); if (img) fig.style.setProperty("--pose", deps.pose(img, u, a.pose, u.id === scene.source.id ? scene.ability : null) || 1);
        fig.classList.toggle("is-toppled", a.pose === "knocked-out" && !/\/knocked-out[^/]*$/.test(img?.getAttribute("src") || ""));   // no fallen picture of their own: their standing one lies down
        for (const c of ["is-in", "is-aside", "is-shaken", "is-down"]) fig.classList.toggle(c, a.moves.includes(c));
        let n = fig.querySelector(".cc-surface-number");
        if (a.number && !n) { n = document.createElement("b"); n.className = `cc-surface-number is-${a.number.kind}${playing.still ? " is-still" : ""}`; n.textContent = a.number.text; fig.append(n); }
        else if (!a.number && n) n.remove();
      });
      if (playing.phase >= ACT.hit && !playing.landed) { playing.landed = true; render(); }
    }
    // How far a runner goes: to just short of the one they strike, along whichever way the stage is laid out.
    function measureRun() {
      const scene = sceneOf(), to = scene.dodger?.before.id || scene.targets?.[0]?.before.id, at = (id) => [...el.querySelectorAll("[data-figure]")].find((f) => f.dataset.figure === id), a = at(scene.source.id), b = to && at(to);
      if (!a || !b || a === b) return;
      const art = (f) => (f.querySelector(".cc-duel-art") || f).getBoundingClientRect(), p = art(a), q = art(b), dx = (q.left + q.right - p.left - p.right) / 2, dy = q.bottom - p.bottom, gap = (p.width + q.width) * .58;
      const far = Math.hypot(dx, dy) || 1, k = Math.max(0, far - gap) / far; a.style.setProperty("--run-x", `${Math.round(dx * k)}px`); a.style.setProperty("--run-y", `${Math.round(dy * k)}px`);
    }
    // ui.js drives these from the same clock as the pop-up: play() on a scene's first frame, tick() on each one after, play(null) at the end.
    // `still` (reduced motion, or Animation: Fast): the blow is shown landed for as long as the scene lasts, and nobody moves.
    function play(scenes, index = 0, still = false) {
      if (!shown) return;
      if (!scenes) { if (playing) { playing = null; render(); } return; }
      map = null; playing = { scenes, index, still, phase: still ? scenes[index].timeline?.miss ?? ACT.hit : 0, landed: still }; render();
      if (index === 0) el.querySelector(".cc-surface-stage").scrollIntoView({ block: "nearest" });   // a phone's cards are below the stage: bring the action back into view
    }
    function tick(phase) { if (!shown || !playing || playing.still) return; playing.phase = phase; frame(); }

    function render() {
      if (!shown) return;
      let s = deps.state(); if (!s) return;
      if (playing) s = shownState(s, playing.scenes, playing.index, playing.phase);
      const id = deps.controlledId(s), me = s.actors[id];
      if (!me) return;
      sizeNow = sizesOf(s, deps.scale);
      const v = viewFor(deps.E, s, id, { busy: !!playing || deps.busy() });
      if (map && v.surface && !myTurn(v) && map.kind !== v.surface.kind) map = null;   // the foe's attack asks for an answer: its buttons are under the map
      if (!playing) menuTall = el.querySelector(".cc-surface-menu")?.offsetHeight || 0;
      if (!v.surface) { picking = null; asking = false; more = false; said = null; }
      if (build && !(myTurn(v) && build.unit === id && v.surface.abilities.some((x) => x.id === build.ability && x.parts) && (build.step = SP.step(deps.E, s, id, build.ability, build.picked)))) build = null;   // it ends with the turn, or once nothing can follow
      if (map?.part && !build?.step.choices) map = null;
      if (map?.aim && !v.surface?.abilities?.some((x) => x.id === map.aim && (x.ground || map.part))) map = null;   // an aim ends with the turn, or once its technique can't be used
      const foe = v.foes[0] ? s.actors[v.foes[0].id] : null;
      const st = stageFor(deps.E, s, id), cast = playing ? castOf(s, sceneOf(), id) : { left: [], right: [] };
      if (playing && sceneOf().area) st.tint = { color: sceneOf().area, sides: ["left", "right"].filter((c) => cast[c].some((u) => sceneOf().targets.some((t) => t.before.id === u.id))) };
      const side = (list, own, right) => { const all = list.length ? list : own ? [own] : []; return all.length > 1 ? `<div class="cc-surface-cast is-${Math.min(4, all.length)}">${all.map((u) => figure(u, right)).join("")}</div>` : all.map((u) => figure(u, right)).join(""); };
      const rich = [v.mine].concat(v.allies, v.foes), hadFocus = el.contains(document.activeElement);
      const mapSeen = SM.mapView(deps.E, s, id);
      el.innerHTML = `${flavorOn() ? stripHtml(v) : ""}<div class="cc-surface-stage">${stageHtml(st, {
          plate: (p) => { const f = rich.find((x) => x && x.id === p.id); return stagePlate(Object.assign({}, f || {}, p, { id: p.id }), p.corner); },
          mine: side(cast.left, me, true),
          foe: side(cast.right, foe, false),
          map: `<button type="button" class="cc-surface-map" data-surface="map" aria-haspopup="dialog" aria-label="${esc(SM.mapLabel(deps.E, s, mapSeen, myTurn(v)))}" title="Map: pick where to stand"${playing ? " disabled" : ""}>${SM.smallHtml(mapSeen)}</button>`,
          gap: `<span class="cc-surface-kicker">Forum</span><b data-distance>${esc(v.distance)}</b>`,
        })}</div>
        <div class="cc-surface-menu"${playing && menuTall ? ` style="min-height:${menuTall}px"` : ""}>${deps.teach ? `<p class="cc-surface-hint" data-hint>${esc(TEACH_HINT)}</p>` : rangeHint(s, id, v.surface)}<div class="cc-surface-deck">${portraitHtml(v.surface ? me : st.portrait && s.actors[st.portrait.id])}<div class="cc-surface-whose" data-whose>${esc(v.whose)}</div><div class="cc-surface-choices">${menuHtml(v)}</div></div></div>${map ? mapHtml(s, id, v) : ""}`;
      el.querySelectorAll(".cc-surface-figure img[data-key], .cc-surface-tile-unit img[data-key]").forEach((img) => {
        const right = !!img.closest(".is-mine"); img.style.transform = `scaleX(${deps.flip(img.dataset.key, right) ? -1 : 1})`;
      });
      el.querySelectorAll("[data-surface]").forEach((b) => {
        b.onclick = () => {
          if (suppressTarget === b) { suppressTarget = null; return; }
          pick(b, v);
        };
      });
      if (playing) {   // a redraw mid-scene (the bars, at the hit) puts everyone straight where they already were: no second dash
        const redraw = playing.phase > 0 && !!playing.drawn, figs = [...el.querySelectorAll("[data-figure]")]; playing.drawn = true;
        if (redraw && hadFocus) el.querySelector('[data-surface="skip"]')?.focus({ preventScroll: true });
        measureRun(); if (redraw) figs.forEach((x) => x.classList.add("is-cut")); frame(); if (redraw) figs.forEach((x) => { x.getBoundingClientRect(); x.classList.remove("is-cut"); });
      }
      { const q = el.querySelector("[data-question]"); if (q) questionPanel(q.dataset.question).wire(q, s, (a) => { if (!deps.busy()) act(a); }); }
      wireRow(v); wireFlavor(v); if (map) wireMap(s, id, v);
      if (flavorOn() && !playing && !map) {
        const host = document.getElementById("duelHost");
        if (host) {
          const place = () => {
            const want = el.getBoundingClientRect().top - host.getBoundingClientRect().top + host.scrollTop;
            host.scrollTop = Math.max(0, want - 8);
          };
          place();
          requestAnimationFrame(place);
        }
      }
    }

    // ── the map (surface-map.js): small in the corner, large while picking where to stand ──
    const myTurn = (v) => v.surface?.kind === "turn";
    const choicesNow = (s, id, v) => (!myTurn(v) ? [] : map.part ? build?.step.choices || [] : map.aim ? SF.aimChoices(deps.E, s, id, map.aim) : SM.moveChoices(deps.E, s, id));
    function mapHtml(s, id, v) {
      const view = SM.mapView(deps.E, s, id), choices = choicesNow(s, id, v), choice = choices.find((c) => SM.keyOf(c.at) === map.pick) || null;
      if (!choice) map.pick = null;
      const aim = map.aim && v.surface?.abilities?.find((a) => a.id === map.aim), part = map.part && build?.step, title = part ? `${aim.name}. ${part.ask}` : aim ? `${aim.name}: where?` : "Where to stand";
      const words = part ? (choice ? part.after : part.before) : aim ? SM.aimWords(view, { choices, choice }) : SM.mapWords(view, { choices, choice, foes: choice ? SM.inRangeFrom(deps.E, s, id, choice) : [], myTurn: myTurn(v), tempo: s.actors[id].tempo });
      return `<div class="cc-surface-map-back${map.shown ? "" : " is-new"}" data-map-back><section class="cc-surface-map-big" role="dialog" aria-modal="true" aria-label="${esc(title)}">
        <h2 class="cc-surface-whose">${esc(title)}</h2>
        <div class="cc-surface-map-scroll">${SM.bigHtml(view, { choices, pick: map.pick, cursor: map.cursor, covers: aim && choice ? choice.tiles : [], sprite: (u) => deps.sprite(s.actors[u.id]) })}</div>
        <p class="cc-surface-map-words" data-map-words aria-live="polite">${esc(words)}</p>
        <div class="cc-surface-list">${btn('data-surface="map-go"', part ? "Put it here" : aim ? "Use it" : "Move", part ? "" : aim ? `<small>${esc(costText(aim))}</small>` : choice ? apText(choice.apCost) : "", !choice)}${btn('data-surface="map-close"', part ? "Back" : "Close")}</div></section></div>`;
    }
    const tileEl = (at) => el.querySelector(`[data-map-at="${at}"]`);
    function showMap(s, id, aim = null, part = false) { const me = s.actors[id]; map = { pick: null, cursor: SM.keyOf([me.x, me.y]), aim, part, kind: viewFor(deps.E, s, id).surface?.kind }; render(); tileEl(map.cursor)?.focus(); }
    function closeMap() { if (!map) return; if (map.part) { map = null; return partBack(); } const from = map.aim ? `[data-card="${map.aim}"]` : '[data-surface="map"]'; map = null; render(); el.querySelector(from)?.focus({ preventScroll: true }); }
    // A first press picks the tile and says what it costs; a second press on it, or Move, goes.
    function pressTile(at) {
      if (!map) return;
      const s = deps.state(), id = deps.controlledId(s), v = viewFor(deps.E, s, id, { busy: deps.busy() }), c = choicesNow(s, id, v).find((x) => SM.keyOf(x.at) === at);
      map.cursor = at;
      if (c && map.pick === at) return go(c);
      map.pick = c ? at : null; render(); tileEl(at)?.focus();
    }
    function go(choice) { const part = map.part; map = null; if (part) return partPicked(choice); act(choice.action); }
    // ── a technique put together from its parts: one question at a time, Back takes back the last answer ──
    const partFocus = () => { const s = deps.state(), id = deps.controlledId(s); if (build?.step.choices) return showMap(s, id, build.ability, true); (el.querySelector('[data-surface="part"]') || el.querySelector("[data-card]"))?.focus({ preventScroll: true });
      requestAnimationFrame(() => el.querySelector(".cc-surface-parts")?.scrollIntoView({ block: "nearest" })); };   // a phone's cards are below the stage: bring the new list into view, after render() has put the page back
    const partAsk = (picked) => { build = { ...build, picked }; render(); partFocus(); };
    function partPicked(o) { if (o.action) { build = null; return act(o.action); } partAsk([...build.picked, o.pick]); }
    function partBack() { const from = build.ability; if (build.picked.length) return partAsk(build.picked.slice(0, -1)); build = null; render(); el.querySelector(`[data-card="${from}"]`)?.focus({ preventScroll: true }); }
    function act(action) { more = false; said = null; deps.act(action); }   // every action closes the rest of the row, so the first five are back
    function wireMap(s, id, v) {
      map.shown = true; const back = el.querySelector("[data-map-back]"), view = SM.mapView(deps.E, s, id);
      back.onclick = (e) => { if (e.target === back) closeMap(); };
      back.querySelectorAll("[data-map-at]").forEach((b) => { b.onclick = () => pressTile(b.dataset.mapAt); });
      back.onkeydown = (e) => {
        if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); return closeMap(); }
        const at = e.target.dataset?.mapAt, to = at && SM.stepFrom(view, at, e.key);
        if (to) { e.preventDefault(); e.target.tabIndex = -1; map.cursor = to; const n = tileEl(to); n.tabIndex = 0; n.focus(); return; }
        if (e.key === "Tab") {   // the keys stay in the map until it closes
          const stops = [tileEl(map.cursor), ...back.querySelectorAll(".cc-surface-list button:not(:disabled)")], i = stops.indexOf(document.activeElement);
          e.preventDefault(); stops[(i + (e.shiftKey ? -1 : 1) + stops.length) % stops.length].focus();
        }
      };
      if (!el.contains(document.activeElement)) tileEl(map.cursor)?.focus();
    }

    function clearPress() {
      if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; }
      pressOrigin = null;
    }

    function closeDetail() {
      if (detailEl) { detailEl.remove(); detailEl = null; }
      suppressTarget = null;
    }

    function openDetail(a, title = "Ability") {
      closeDetail();
      const sheet = document.createElement("aside");
      sheet.className = "cc-surface-detail";
      sheet.setAttribute("role", "dialog");
      sheet.setAttribute("aria-label", title);
      const help = a.id ? abilityHelp(a.id) : a.help;
      sheet.innerHTML = `<h2>${esc(title)}</h2><h3>${esc(a.id ? a.name : a.label)}</h3>
        <div class="cc-surface-detail-meta"><span>${a.apCost == null ? "" : `${a.apCost} AP`}</span><span>${esc(a.signifier || "")}</span></div>
        <p data-detail-help>${esc(help || a.signifier || "")}</p>
        <button type="button" data-surface-detail="close">Close</button>`;
      sheet.querySelector("[data-surface-detail=close]").onclick = () => closeDetail();
      (el.closest(".cc") || document.body).appendChild(sheet);
      detailEl = sheet;
    }

    function wireFlavor(v) {
      if (!flavorOn()) return;
      // Fold the battle log to a one-line bar; tap toggles.
      const log = cc.querySelector("#ccLog");
      if (log && !log.dataset.fm2Log) {
        log.dataset.fm2Log = "1";
        log.addEventListener("click", () => log.classList.toggle("is-open"));
      }
      // Long-press (500 ms) opens the detail sheet; move >10 px cancels; tap still acts.
      el.querySelectorAll('[data-surface="ability"], [data-verdict]').forEach((b) => {
        b.onpointerdown = (ev) => {
          if (ev.button != null && ev.button !== 0) return;
          clearPress();
          if (suppressTarget === b) suppressTarget = null;
          pressOrigin = { x: ev.clientX, y: ev.clientY, id: b.dataset.ability };
          const abilityId = b.dataset.ability;
          pressTimer = setTimeout(() => {
            pressTimer = null;
            const s = deps.state();
            if (!s) return;
            const fresh = viewFor(deps.E, s, deps.controlledId(s), { busy: deps.busy() });
            if (!el.contains(b)) return;
            if (b.dataset.verdict) {
              if (fresh.surface?.asks !== "judgment") return;
              const option = verdicts(s).find((a) => a.move === b.dataset.verdict);
              if (option) openDetail(option, "Guilty verdict");
            } else {
              const a = fresh.surface?.abilities?.find((x) => x.id === abilityId);
              if (!a) return;
              openDetail(a);
            }
            suppressTarget = b;
          }, LONG_MS);
        };
        b.onpointermove = (ev) => {
          if (!pressOrigin) return;
          const dx = ev.clientX - pressOrigin.x, dy = ev.clientY - pressOrigin.y;
          if (dx * dx + dy * dy > MOVE_PX * MOVE_PX) {
            clearPress();
            suppressTarget = b;
          }
        };
        b.onpointerup = () => clearPress();
        b.onpointercancel = () => clearPress();
        b.onpointerleave = () => clearPress();
      });
    }

    function pick(b, v) {
      if (b.dataset.surface === "skip") return deps.skip();
      if (deps.busy()) return render();   // the fight is held (a scene, or the opening narration drawn over a surface painted just before it): nothing acts, the menu redraws as a wait
      const m = v.surface, what = b.dataset.surface;
      if (what === "map") { const s = deps.state(); return showMap(s, deps.controlledId(s)); }
      if (what === "map-close") return closeMap();
      if (what === "map-go") return map?.pick && pressTile(map.pick);
      if (what === "open") { asking = true; return render(); }
      if (what === "open-no") { asking = false; return render(); }
      if (what === "open-yes") { asking = false; close(); return deps.openMap(); }
      if (what === "more") { more = !more; said = null; render(); return el.querySelector(`[data-row="${more ? "rest" : "five"}"] [data-surface="more"]`)?.focus({ preventScroll: true }); }
      if (what === "back") { picking = null; return render(); }
      if (what === "part-back") return build ? partBack() : render();
      if (what === "part") { const o = build?.step.options?.[+b.dataset.i]; return o ? partPicked(o) : render(); }
      if (!m) return;
      let action = null;
      if (what === "ability") {
        const a = m.abilities.find((x) => x.id === b.dataset.ability);
        if (a?.ground) { const s = deps.state(); return showMap(s, deps.controlledId(s), a.id); }
        if (a?.parts) { build = { ability: a.id, unit: v.surface.actor }; return partAsk([]); }
        if (!a || !a.targets.length) return;
        if (a.targets.length > 1) { picking = a.id; return render(); }
        action = a.targets[0].action;
      } else if (what === "target") action = m.abilities.find((x) => x.id === picking)?.targets[+b.dataset.i]?.action;
      else if (what === "line") action = m.line?.options[+b.dataset.i]?.action;
      else if (what === "advance") action = m.advance?.action;
      else if (what === "withdraw") action = m.withdraw?.action;
      else if (what === "jackIn") action = m.jackIn?.action;
      else if (what === "guard") action = m.guard?.action;
      else if (what === "end") action = m.end?.action;
      else if (what === "r-guard") action = m.guard?.action;
      else if (what === "r-dodge") action = m.dodge?.action;
      else if (what === "r-horn") action = m.horns?.[+b.dataset.i]?.action;
      else if (what === "r-take") action = m.takeIt?.action;
      picking = null;
      if (action) act(action);
    }

    function close() {
      if (!shown) return;
      shown = false; clearPress(); closeDetail(); cc.classList.remove("cc-surface-on"); el.remove();
    }
    return { render, close, play, tick, stages, get shown() { return shown; }, LONG_MS, MOVE_PX, flavorOn, abilityHelp };
  }

  return { mount, stages, runsIn, sizesOf, actionAt, hitAgain, shownState, castOf, stageFor, stageHtml, rowFor, viewFor, forumSetup, foeRoster, distanceLine, TEACH_HINT, flavorOn, abilityHelp, LONG_MS, MOVE_PX };
});
