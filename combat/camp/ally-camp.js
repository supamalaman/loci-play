"use strict";
// The Camp (muse-allyship-spec AS2; R-20261214-18, R-20261222-70, -72, -94): everyone on the ally list stands around the fire, and
// you click a person to talk. Mounts town/town.js on a layout made from the list on every visit; the list itself is never copied.
// Beside each person stand their three bars, except for someone whose bond is a keepsake: no bar and no number is ever drawn
// for them. The person who asked to speak with you (account.campCalls) carries a mark.
//
//   STORIES[id] = { opens(account), next(account) }   a character spec adds its own row. `opens` reads the flag that spec plants; a row
//                 without one stays shut. `next` gives { text, answers: [{ text, fills: [main bar, second bar] }] }, or null.
//   mount(host, ctx)   ctx = { account(), setAccount(a), person(id) -> { name, sprite, scale }, sheet?(id) -> html, Town, back(), plays, stories? }
//   current()          the open visit, or null (the page test drives it)
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("../account/account.js"));
  else root.ConceptCombatAllyCamp = factory(root.ConceptCombatAccount);
})(typeof self !== "undefined" ? self : this, function (A) {
  const esc = (s) => String(s ?? "").replace(/[&<>\x22]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\x22": "&quot;" }[c]));
  const BARS = [["love", "Love", "#f08aa2"], ["friendship", "Friendship", "#8fd4a0"], ["competition", "Competition", "#f0b35a"]];
  const FULL = A.ALLYSHIP_STEPS[A.ALLYSHIP_STEPS.length - 1];
  const KEEPSAKE = new Set(["christmas_daughter"]);   // R-20261222-94, -98: her one ornament shows the bond (REL1 draws it)
  const SASQUATCH = "sasquatch";   // home once his bead is opened here, or a tamer won him over (R-20261224-87, R-20261225-68). No bars, no levels (R-20261224-88)
  const STORIES = {};
  const GROUND = { grass: ["#3f5a3a", "#3b5537"], dirt: ["#7a6248", "#725b43"] };

  const called = (account) => A.campCall(account);
  const callLine = (name) => `${name} would like to speak with you at camp`;
  // What stands beside a person: their bars, or null for a keepsake.
  function barsOf(account, id) {
    if (KEEPSAKE.has(id) || id === SASQUATCH) return null;
    const r = account?.allyship?.[id];
    return BARS.filter(([key]) => key !== "love" || A.allyshipAllowsLove(id)).map(([key, label, colour]) => ({ key, label, colour, value: r?.[key] || 0, part: Math.min(1, (r?.[key] || 0) / FULL) }));
  }
  function storyStep(account, id, stories = STORIES) {
    const row = Object.hasOwn(stories, id) ? stories[id] : null;
    return row && typeof row.opens === "function" && row.opens(account) === true ? row.next(account) || null : null;
  }

  // Everyone stands as tall as the battle map draws them (R-20261227-10): an ordinary fighter is STAND pixels here.
  const STAND = 96, BIG = 1.5, WIDE = 0.92;   // from BIG up a body gets a seat of its own; WIDE: no big picture is wider than this part of its height
  const NAME = 36;   // room over a head for the name
  // Rings around the fire, as many as the list needs. The side nearest you stays open as the way in.
  function rings(n) {
    const spots = [];
    for (let ring = 0; spots.length < n; ring++) {
      const r = 3.4 + 2.6 * ring, room = Math.floor((2 * Math.PI - 1.1) * r / 2.7), here = Math.min(room, n - spots.length);
      // From the back of the fire outwards, alternating sides, so two people flank it and eight make a circle.
      for (let i = 0; i < here; i++) { const step = Math.ceil(i / 2) * (i % 2 ? 1 : -1), shift = here % 2 ? 0 : 0.5; spots.push([r, -3 * Math.PI / 4 + (step + shift) * 2.7 / r]); }
    }
    return spots;
  }
  // Does a big body at `a` leave whoever stands at `b` in sight? In front of it, clear of its sides, or higher than its name.
  const onScreen = ([r, t]) => { const x = r * Math.cos(t), y = r * Math.sin(t); return [(x - y) * 32, (x + y) * 16]; };
  function clearOf(a, tall, b, other = STAND) {
    const [ax, ay] = onScreen(a), [bx, by] = onScreen(b), gap = Math.hypot(a[0] * Math.cos(a[1]) - b[0] * Math.cos(b[1]), a[0] * Math.sin(a[1]) - b[0] * Math.sin(b[1]));
    return gap >= 2.4 && (by > ay || Math.abs(ax - bx) >= (tall + other) * WIDE / 2 || by < ay - tall - NAME);
  }
  // The big ones sit down first, the biggest at the back of the fire; the rest take the places where nobody is hidden behind them.
  function seats(scales) {
    const big = scales.map((s, i) => [s * STAND, i]).filter(([h]) => h >= BIG * STAND).sort((a, b) => b[0] - a[0]);
    if (!big.length) return rings(scales.length);
    const out = [], taken = [];
    for (const [tall, i] of big) {
      let at = null;
      for (let n = 1; !at; n += 2) at = rings(n).find((c) => taken.every((t) => clearOf(t.at, t.tall, c, tall) && clearOf(c, tall, t.at, t.tall))) || null;
      taken.push({ at, tall }); out[i] = at;
    }
    const small = scales.map((_, i) => i).filter((i) => !out[i]);
    for (let n = small.length + 1 | 1; ; n += 2) {   // an odd ring has the big one in its middle and a place close by on either side
      const free = rings(n).filter((c) => taken.every((t) => clearOf(t.at, t.tall, c)));
      if (free.length >= small.length) { small.forEach((i, k) => { out[i] = free[k]; }); return out; }
    }
  }
  function layout(ids, scales = ids.map(() => 1)) {
    const spots = seats(scales);
    const reach = spots.length ? Math.max(...spots.map(([r]) => r)) : 3.4, SIZE = Math.ceil(2 * reach + 7), mid = SIZE / 2;
    const surfaceAt = (x, y) => x < 0 || y < 0 || x >= SIZE || y >= SIZE ? null : Math.hypot(x + 0.5 - mid, y + 0.5 - mid) <= 2.6 || (Math.abs(x - y) <= 1 && x + y > SIZE) ? "dirt" : "grass";
    const fire = Math.floor(mid - 0.5), buildings = [{ id: "fire", name: "The Fire", sprite: "objects/campfire", at: [fire, fire], size: 1 }];
    const trees = ["scotsPine", "oldOak", "silverBirch"];   // the two back edges only: nobody stands behind a tree
    for (let i = 0, k = 0; i + 2 <= SIZE; i += 3, k++) {
      buildings.push({ id: `tree-l${k}`, name: "Tree", sprite: `objects/rustic/${trees[k % 3]}`, at: [0, i], size: 2 });
      if (i) buildings.push({ id: `tree-r${k}`, name: "Tree", sprite: `objects/rustic/${trees[(k + 1) % 3]}`, at: [i, 0], size: 2 });
    }
    buildings.push({ id: "way-out", name: "The Way Back", sprite: "objects/cairn", at: [SIZE - 1, SIZE - 3], size: 1, opens: "leave", verb: "Return to town" });
    const near = SIZE > 18 ? fire + 3.5 : SIZE - 2.5;   // a big camp scrolls with you, so you arrive by the fire with everyone in view
    return { SIZE, surfaceAt, buildings, TILE_W: 64, TILE_H: 32, fire: [fire + 0.5, fire + 0.5], start: { at: [near, near], facing: { back: true, left: false } },
      spots: spots.map(([r, a]) => [fire + 0.5 + r * Math.cos(a), fire + 0.5 + r * Math.sin(a)]) };
  }

  let open = null;   // one visit at a time
  function mount(host, ctx) {
    if (open) open.close();
    const list = A.panelAllies(ctx.account(), [], { lock: false }).map((r) => r.id);   // the ally list, and only the list
    if (A.sasquatchHome(ctx.account())) list.push(SASQUATCH);   // and the one Sasquatch, once he is home
    const who = list.map((id) => ctx.person(id)), plan = layout(list, who.map((p) => p.scale || 1)), call = () => (ctx.plays === false ? null : called(ctx.account()));
    const people = list.map((id, i) => { const p = who[i], scale = p.scale || 1; return { id, name: p.name, sprite: `${p.sprite}/idle`, height: STAND * scale, ...(scale >= BIG ? { radius: 0.36 * scale } : {}), at: plan.spots[i], click: true, faceLeft: plan.spots[i][0] - plan.spots[i][1] > plan.fire[0] - plan.fire[1] }; });
    host.innerHTML = "";
    const inner = document.createElement("div"); inner.className = "cc-camp"; host.appendChild(inner);
    let panel = null, ended = false, town = null;

    function closeTalk(focus) { if (!panel) return; const back = panel.back; panel.remove(); panel = null; if (focus && back?.isConnected) back.focus(); }
    function barsHtml(id) {
      const bars = barsOf(ctx.account(), id); if (!bars) return "";
      return `<div class="cc-camp-bars">${bars.map((b) => `<div><span>${b.label}</span><span class="cc-camp-bar" role="img" aria-label="${b.label} ${b.value} of ${FULL}" style="--fill:${b.part * 100}%;--bar:${b.colour}">${A.ALLYSHIP_STEPS.slice(0, -1).map((s) => `<i style="left:${s / FULL * 100}%"></i>`).join("")}</span><b>${b.value}</b></div>`).join("")}</div>`;
    }
    function openTalk(npc) {
      if (ended) return;
      const back = panel?.back || document.activeElement; closeTalk(false);
      const pos = town.state.pos; npc.faceLeft = npc.at[0] - npc.at[1] > pos[0] - pos[1];   // greeted: they turn toward you
      const step = ctx.plays === false ? null : storyStep(ctx.account(), npc.id, ctx.stories), asked = call()?.id === npc.id;
      const waiting = asked || (ctx.plays !== false && (ctx.account().campCalls || []).some((c) => c.id === npc.id));   // their turn to ask comes after the first
      panel = document.createElement("div"); panel.className = "cc-camp-talk"; panel.back = back; panel.dataset.ally = npc.id;
      panel.setAttribute("role", "dialog"); panel.setAttribute("aria-label", `Talk to ${npc.name}`);
      panel.innerHTML = `<div class="cc-card"><figure><img src="combat/sprites/${esc(npc.sprite)}.png" alt=""></figure><div><h2 tabindex="-1">${esc(npc.name)}</h2>${asked ? `<p class="cc-camp-asked">Would like to speak with you</p>` : ""}
        ${barsHtml(npc.id)}
        ${step ? `<p class="cc-camp-line">${esc(step.text)}</p><div class="cc-camp-answers">${step.answers.map((a, i) => `<button type="button" data-answer="${i}">${esc(a.text)}</button>`).join("")}</div>` : waiting ? "" : `<p class="cc-muted">${npc.id === SASQUATCH ? "He stands near the fire and watches you. He is home." : "Nothing new to talk about yet."}</p>`}
        <div class="cc-camp-foot">${ctx.sheet ? `<button type="button" data-camp-sheet>Their sheet</button>` : ""}<button type="button" data-camp-back>Back (Esc)</button></div></div></div>`;
      inner.appendChild(panel);
      panel.querySelector("[data-camp-back]").onclick = () => closeTalk(true);
      panel.querySelectorAll("[data-answer]").forEach((b) => { b.onclick = () => {
        const [main, second] = step.answers[Number(b.dataset.answer)].fills;
        ctx.setAccount(A.grantAllyship(ctx.account(), npc.id, main, second).account); openTalk(npc);
      }; });
      const door = panel.querySelector("[data-camp-sheet]"); if (door) door.onclick = () => openSheet(npc);
      panel.querySelector("h2").focus();
    }
    // Everything about them, on one page (R-20261227-55). Back, or Esc, returns to the talk it was opened from.
    function openSheet(npc) {
      if (ended || !panel) return;
      const back = panel.back; panel.remove(); panel = document.createElement("div"); panel.className = "cc-camp-talk cc-camp-sheet"; panel.back = back; panel.dataset.sheet = npc.id;
      panel.setAttribute("role", "dialog"); panel.setAttribute("aria-label", `${npc.name}'s sheet`);
      panel.up = () => { openTalk(npc); panel.querySelector("[data-camp-sheet]")?.focus(); };
      panel.innerHTML = `<div class="cc-card"><figure><img src="combat/sprites/${esc(npc.sprite)}.png" alt=""></figure><div>${ctx.sheet(npc.id)}<button type="button" data-camp-back>Back to ${esc(npc.name)} (Esc)</button></div></div>`;
      inner.appendChild(panel); panel.querySelector("[data-camp-back]").onclick = panel.up;
      const h = panel.querySelector("h3"); if (h) { h.tabIndex = -1; h.focus(); }
    }
    // His bead, opened here: the press spends it, writes his record and saves, then the camp is drawn again with him in it.
    const holds = () => ctx.plays !== false && !A.sasquatchHome(ctx.account()) && (ctx.account().beads || []).some((b) => b?.kind === SASQUATCH);
    function openBead() {
      if (ended || !holds()) return;
      const back = panel?.back || document.activeElement; closeTalk(false);
      panel = document.createElement("div"); panel.className = "cc-camp-talk"; panel.back = back; panel.dataset.bead = SASQUATCH;
      panel.setAttribute("role", "dialog"); panel.setAttribute("aria-label", "The Sasquatch's bead");
      panel.innerHTML = `<div class="cc-card"><figure><img src="combat/sprites/${SASQUATCH}/idle.png" alt=""></figure><div><h2 tabindex="-1">The Sasquatch's bead</h2><p class="cc-camp-line">There is only one of him. Open it and he comes home for good.</p>
        <div class="cc-camp-answers"><button type="button" data-open-bead>Open the bead</button></div><button type="button" data-camp-back>Not yet (Esc)</button></div></div>`;
      inner.appendChild(panel);
      panel.querySelector("[data-camp-back]").onclick = () => closeTalk(true);
      panel.querySelector("[data-open-bead]").onclick = () => {
        const r = A.openSasquatchBead(ctx.account()); if (!r.ok) return closeTalk(true);
        ctx.setAccount(r.account); mount(host, { ...ctx, bead: false }).greet(r.line);
      };
      panel.querySelector("h2").focus();
    }
    function greet(line) { openTalk(people.find((p) => p.id === SASQUATCH)); const said = panel?.querySelector(".cc-muted"); if (said) { said.className = "cc-camp-line"; said.textContent = line; } }
    const onKey = (e) => { if (panel && e.key === "Escape") { e.preventDefault(); if (panel.up) panel.up(); else closeTalk(true); } };
    function stop() { if (ended) return; ended = true; closeTalk(false); town.destroy(); removeEventListener("keydown", onKey); open = null; }
    const leave = () => { stop(); ctx.back(); };

    // Over each head: the name, the bars, and the mark of the one who asked for you.
    function decorate(g, npc, { x, top }) {
      const bars = barsOf(ctx.account(), npc.id), asked = call()?.id === npc.id; let y = top - 6;
      if (bars) { y -= 15; bars.forEach((b, i) => { const by = y + 2 + i * 5; g.fillStyle = "#10150fcc"; g.fillRect(x - 24, by, 48, 4); g.fillStyle = b.colour; g.fillRect(x - 23, by + 1, 46 * b.part, 2); }); }
      g.textAlign = "center"; g.font = "600 12px ui-sans-serif, system-ui"; g.lineWidth = 3; g.strokeStyle = "#10150fcc";
      g.strokeText(npc.name, x, y - 3); g.fillStyle = town?.state.hover === npc || asked ? "#ffe9a8" : "#f4f0e4"; g.fillText(npc.name, x, y - 3);
      if (asked) { const my = y - 30; g.fillStyle = "#ffe9a8"; g.beginPath(); g.ellipse(x, my, 13, 10, 0, 0, Math.PI * 2); g.fill(); g.beginPath(); g.moveTo(x - 4, my + 8); g.lineTo(x + 5, my + 8); g.lineTo(x, my + 15); g.fill();
        g.fillStyle = "#2a2418"; for (const d of [-5, 0, 5]) { g.beginPath(); g.arc(x + d, my, 1.6, 0, Math.PI * 2); g.fill(); } }
    }
    const asker = call()?.id, tall = people.filter((p) => p.radius).sort((a, b) => b.height - a.height)[0];
    town = ctx.Town.create(inner, { walker: ctx.walker, town: { ...plan, npcs: people }, title: "The Camp", ground: GROUND, centerOnPlayer: plan.SIZE > 18, startAt: plan.start.at, startFacing: plan.start.facing,
      glow: { at: plan.fire, radius: 6, colour: "#ffb45a55" }, decorate, ...(tall ? { tallest: { at: tall.at, height: tall.height + NAME } } : {}),
      nav: [{ id: "leave", label: "← Back to town" }, ...(holds() ? [{ id: "open-bead", label: "● Open the Sasquatch's bead" }] : []), ...people.map((p) => ({ id: `talk-${p.id}`, label: `${p.id === asker ? "● " : ""}${p.name}` }))],
      onTalk: openTalk, onOpen: (id) => (id === "leave" ? leave() : id === "open-bead" ? openBead() : openTalk(people.find((p) => `talk-${p.id}` === id))) });
    if (!people.length) { const p = document.createElement("div"); p.className = "cc-camp-empty"; p.innerHTML = `<b>No one is at camp yet</b><span>Allies you earn will gather around this fire.</span>`; inner.appendChild(p); }
    addEventListener("keydown", onKey);
    open = { town, people, openTalk, openBead, greet, close: stop };
    if (ctx.bead) openBead();
    return open;
  }
  return { mount, current: () => open, layout, STAND, WIDE, barsOf, storyStep, called, callLine, STORIES, KEEPSAKE };
});
