"use strict";
// The Skills screen (claude-skill-trees-spec ST2; Mala, R-20261205-102): a tab for each tree, the tree in tier bands, and a pane that says what
// the chosen skill does, needs and costs. It replaces the Perks list (ui.js opens it from the character sheet and the Ledger House). The rules
// are in skill-trees.js; the look is Palace Night (.cc-skills in combat.css).
//
//   card(account)     the character sheet's Skills card: points to spend, each tree's level and ranks, and the button
//   mount(host, ctx)  draw and wire; ctx = { account(), setAccount(a), back(), backLabel, tree, trees }   `trees` stands in for treesFor() in a test
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./skill-trees.js"), require("./skill-icons.js"), require("./account.js"));
  else root.ConceptCombatSkillsUI = factory(root.ConceptCombatSkillTrees, root.ConceptCombatSkillIcons, root.ConceptCombatAccount);
})(typeof self !== "undefined" ? self : this, function (T, Icons, A) {
  const esc = (s) => String(s ?? "").replace(/[&<>\x22]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const TIERS = { novice: "Novice", adept: "Adept", expert: "Expert" }, KINDS = { general: "General", character: "Character", concept: "Concept" };
  const LOCK = `<svg class="cc-skill-lock" viewBox="0 0 12 12" aria-hidden="true"><path d="M3.5 5.5V4a2.5 2.5 0 0 1 5 0v1.5h1V11h-7V5.5zM5 5.5h2V4a1 1 0 0 0-2 0z" fill="currentColor"/></svg>`;
  const count = (n, what) => `${n} ${what} point${n === 1 ? "" : "s"}`;
  const nameOf = (id) => (typeof self !== "undefined" && self.ConceptCombatSummons?.data?.summons?.[id]?.name) || id;
  const both = (own, acct, tree) => joined([own ? count(own, tree.name) : "", acct ? count(acct, "account") : ""]);
  const joined = (parts) => parts.filter(Boolean).join(", ").replace(/, (?=[^,]*$)/, " and ");
  // What a refund brings back: this tree's points, those of a tree a skill used to stand in, and account points.
  const refund = (r, tree, trees) => joined([r.tree ? count(r.tree, tree.name) : "", ...Object.entries(r.elsewhere).map(([id, n]) => count(n, esc(trees[id]?.name || id))), r.accountPoints ? count(r.accountPoints, "account") : ""]);
  const refunded = (r) => r.tree + r.accountPoints + Object.values(r.elsewhere).reduce((n, x) => n + x, 0);
  const ranks = (account, tree) => [tree.skills.reduce((n, k) => n + T.rankOf(account, k.id), 0), tree.skills.reduce((n, k) => n + k.cap, 0)];

  // owned: some rank is yours. open: can be bought now. short: only the points are missing. locked: something else is.
  function stateOf(account, tree, k, trees) {
    if (T.rankOf(account, k.id) >= k.cap) return "full";
    if (!T.refusal(account, tree.id, k.id, { trees })) return "open";
    return T.refusal({ ...account, perkPoints: 1e9, trees: { ...account.trees, [tree.id]: { ...account.trees?.[tree.id], points: 1e9 } } }, tree.id, k.id, { trees }) ? "locked" : "short";
  }

  function card(account) {
    const n = T.accountPoints(account);
    return `<section class="cc-gaia-regard cc-skills-card"><h3>Skills · ${count(n, "account")}</h3><ul>${Object.values(T.treesFor()).map((t) => { const [have, all] = ranks(account, t); return `<li><b>${esc(t.name)}</b> level ${T.levelOf(account, t.id)} · ${count(T.pointsOf(account, t.id), t.name)} · ${have} of ${all} ranks</li>`; }).join("")}</ul><p><button type="button" id="ccSheetSkills">Open Skills</button></p></section>`;
  }

  function node(account, tree, k, trees, picked) {
    const have = T.rankOf(account, k.id), state = stateOf(account, tree, k, trees);
    const said = { full: "every rank learned", open: "can be learned", short: "not enough points", locked: "locked" }[state];
    return `<button type="button" class="cc-skill is-${k.shape} is-${state}${have ? " is-owned" : ""}${picked ? " is-picked" : ""}" data-skill="${esc(k.id)}" aria-pressed="${picked}"${picked ? ` aria-describedby="ccSkillPane"` : ""} aria-label="${esc(k.name)}, rank ${have} of ${k.cap}, ${said}"${k.at ? ` style="grid-column:${k.at[0]};grid-row:${k.at[1]}"` : ""}>
      <span class="cc-skill-frame"><i>${Icons.svg(k.id)}</i>${state === "locked" ? LOCK : ""}</span><b>${esc(k.name)}</b><small class="cc-skill-pips">${k.cap > 6 ? `${have}/${k.cap}` : Array.from({ length: k.cap }, (_, i) => `<i class="${i < have ? "on" : ""}"></i>`).join("")}</small></button>`;
  }

  function band(account, tree, tier, trees, pick) {
    const list = tree.skills.filter((k) => k.tier === tier); if (!list.length) return "";
    const wide = Math.max(0, ...tree.skills.map((k) => k.at?.[0] || 0));   // every band as wide as the widest, so a line runs straight from tier to tier
    const shut = T.levelOf(account, tree.id) < tree.tiers[tier];
    return `<section class="cc-skill-band${shut ? " is-shut" : ""}" data-tier="${tier}"><div class="cc-skill-grid${wide ? " is-placed" : ""}"${wide ? ` style="grid-template-columns:repeat(${wide}, 108px)"` : ""}>${list.map((k) => node(account, tree, k, trees, k.id === pick)).join("")}</div><h4><span>${TIERS[tier]}</span><small>Level ${tree.tiers[tier]}</small></h4></section>`;
  }

  // What the chosen skill asks for, besides points: [words, met].
  function needs(account, tree, k) {
    if (T.rankOf(account, k.id) >= k.cap) return [];   // a finished skill asks for nothing, even once jail takes the level it opened at
    const out = [], menu = k.perk ? A.rules.perkMenu[k.id] : null, level = k.requires.level || 0, own = T.levelOf(account, tree.id);
    if (menu?.requiresLevel) out.push([`Account level ${menu.requiresLevel}`, (account.level || 1) >= menu.requiresLevel]);
    if (level > 1) out.push([`${tree.name} level ${level}`, own >= level]);
    if (tree.kind !== "general" && tree.tiers[k.tier] > Math.max(1, level)) out.push([`${tree.name} level ${tree.tiers[k.tier]}`, T.tierOpen(account, tree, k)]);
    for (const id of k.requires.skills) out.push([`Skill: ${tree.skills.find((x) => x.id === id)?.name || id}`, T.rankOf(account, id) > 0]);
    const gate = k.perk ? A.deedGate(account, k.id) : null;
    if (gate) out.push([`${gate.need} ${gate.text} (you have ${gate.have})`, false]);
    return out;
  }

  function pane(account, tree, k, trees, note) {
    const have = T.rankOf(account, k.id), state = stateOf(account, tree, k, trees), due = T.price(account, tree.id, k.id, { trees }), asks = needs(account, tree, k), no = T.refusal(account, tree.id, k.id, { trees });
    const held = k.choice === "summon" ? A.unlocksUpTo(account, account.level || 1) : [];
    const pick = k.choice === "summon" && state === "open" ? `<label>Summon <select data-seat-pick>${account.order.filter((x) => !held.includes(x)).map((x) => `<option value="${esc(x)}">${esc(nameOf(x))} · level ${A.rules.unlockLevels[account.order.indexOf(x)]}</option>`).join("")}</select></label>` : "";
    let mantle = "";
    if (k.choice === "mantle") {
      const choices = A.earlyMantles(account);
      if (state === "open") mantle = `<label>Open early <select data-mantle-pick required>
        <option value="">Choose a mantle…</option>${choices.map((m) => `<option value="${esc(m.id)}">${esc(m.name)} · level ${m.level}</option>`).join("")}</select></label>
        <p class="cc-muted">The Monkey King still needs level 78 and a victory.</p>`;
      if (have) {
        const id = account.perkChoices?.earlyMantle, name = choices.find((m) => m.id === id)?.name;
        mantle = name ? `<p class="cc-muted">Open early · ${esc(name)}</p>` : `<p class="cc-muted">You’ve reached this mantle’s level.</p>`;
      }
    }
    const why = no && state !== "full" && !asks.some(([, met]) => !met) ? `<p class="cc-skill-no">${esc(no)}</p>` : "";
    // A general tree's tier holds back its own points, never the skill: account points still pay.
    const tier = tree.kind === "general" && state !== "full" && !T.tierOpen(account, tree, k) ? `<p class="cc-muted">Account points only, until ${esc(tree.name)} level ${tree.tiers[k.tier]}.</p>` : "";
    return `<div class="cc-skill-pane" id="ccSkillPane"><header><i class="cc-skill-face">${Icons.svg(k.id)}</i><div><h3>${esc(k.name)}</h3><p class="cc-skill-kind">${k.kind === "active" ? "Active" : "Passive"} skill · rank ${have} of ${k.cap}</p></div></header>
      ${asks.length ? `<dl><dt>Requires</dt>${asks.map(([words, met]) => `<dd class="${met ? "is-met" : "is-unmet"}">${esc(words)}</dd>`).join("")}</dl>` : ""}
      <p class="cc-skill-text">${esc(k.text)}</p>${pick}${mantle}${tier}${why}
      ${state === "full" ? `<p class="cc-skill-done">${k.cap > 1 ? "Every rank learned" : "Learned"}</p>` : `<button type="button" class="cc-skill-buy" data-learn="${esc(k.id)}"${state === "open" ? "" : " disabled"}>${have ? `Raise to rank ${have + 1}` : "Learn"}<small>${state === "open" ? both(due.tree, due.account, tree) : `${k.cost} point${k.cost === 1 ? "" : "s"}`}</small></button>`}
      ${note ? `<p class="cc-skill-note">${esc(note)}</p>` : ""}</div>`;
  }

  function purse(account, tree, taking, trees) {
    const lvl = T.levelOf(account, tree.id), per = T.rules.xpPerLevel, xp = Math.max(0, account.trees?.[tree.id]?.xp || 0) % per, r = T.respec(account, tree.id, { trees });
    const own = `<dl class="cc-skill-level"><dt>${esc(tree.name)} level</dt><dd>${lvl}</dd><dt>To the next</dt><dd>${xp} of ${per} XP</dd></dl><div class="cc-skill-bar"><i style="width:${(xp / per) * 100}%"></i></div><p class="cc-muted">Grows from: ${esc(tree.track)}.${tree.deeds ? ` Each deed pays up to ${T.rules.deedCap} times a battle.` : ""}</p><dl class="cc-skill-points"><dt>${esc(tree.name)} points</dt><dd>${T.pointsOf(account, tree.id)}</dd></dl>`;
    const gone = r.account ? (account.unlocked || []).filter((x) => !r.account.unlocked.includes(x)) : [], stays = tree.skills.filter((k) => T.kept[k.id] && T.rankOf(account, k.id));
    const back = !ranks(account, tree)[0] ? "" : !r.account ? `<p class="cc-muted">${esc(r.error)}</p>` : taking
      ? `<div class="cc-skill-take"><p>You unlearn this tree, and ${refund(r, tree, trees)} come${refunded(r) === 1 ? "s" : ""} back.${stays.map((k) => ` ${esc(k.name)} stays: ${esc(T.kept[k.id])}.`).join("")}${gone.length ? ` ${esc(gone.map(nameOf).join(", "))} leaves your palace.` : ""} You can do this for one tree, once between battles.</p><button type="button" data-take="yes">Take the points back</button><button type="button" data-take="no">Keep my skills</button></div>`
      : `<button type="button" class="cc-skill-quiet" data-take="ask">Take back this tree's points</button>`;
    return `<div class="cc-skill-purse">${own}${tree.kind === "general" ? `<dl class="cc-skill-points"><dt>Account points</dt><dd>${T.accountPoints(account)}</dd></dl><p class="cc-muted">One for each account level. They buy in any general tree.</p>` : ""}${back}</div>`;
  }

  function html(account, trees, at) {
    const list = Object.values(trees), tree = trees[at.tree], k = tree.skills.find((x) => x.id === at.skill), groups = [...new Set(list.map((t) => t.kind))];
    const [have, all] = ranks(account, tree);
    return `<div class="cc-card cc-skills" role="dialog" aria-label="Skills" tabindex="-1"><header><h2>Skills</h2><nav role="tablist" aria-label="Skill trees"><kbd>Q</kbd>${groups.map((g) => `<div role="presentation">${groups.length > 1 ? `<small class="pn-label">${KINDS[g]}</small>` : ""}${list.filter((t) => t.kind === g).map((t) => `<button type="button" role="tab" data-tree="${esc(t.id)}" aria-selected="${t.id === tree.id}">${esc(t.name)}</button>`).join("")}</div>`).join("")}<kbd>E</kbd></nav><button type="button" id="ccSkillsBack">${esc(at.backLabel)}</button></header>
      <div class="cc-skills-body"><aside><h3 class="cc-skills-title">${esc(tree.name)}<small>${have} of ${all} ranks</small></h3>${k ? pane(account, tree, k, trees, at.note) : `<p class="cc-muted">No skills yet.</p>`}${purse(account, tree, at.taking, trees)}</aside>
      <div class="cc-skills-tree"><svg class="cc-skill-lines" aria-hidden="true"></svg>${Object.keys(TIERS).map((t) => band(account, tree, t, trees, k?.id)).join("")}</div></div></div>`;
  }

  // A line from each skill to every skill it asks for, lit when both are yours.
  function lines(host, account, tree) {
    const box = host.querySelector(".cc-skills-tree"), svg = box.querySelector(".cc-skill-lines"), b = box.getBoundingClientRect();
    const mid = (id) => { const f = box.querySelector(`[data-skill="${id}"] .cc-skill-frame`)?.getBoundingClientRect(); return f && [f.left + f.width / 2 - b.left, f.top + f.height / 2 - b.top]; };
    svg.innerHTML = tree.skills.flatMap((k) => k.requires.skills.map((id) => { const p = mid(id), q = mid(k.id); return p && q ? `<line data-line="${esc(id)}>${esc(k.id)}" x1="${p[0]}" y1="${p[1]}" x2="${q[0]}" y2="${q[1]}" class="${T.rankOf(account, id) && T.rankOf(account, k.id) ? "is-lit" : ""}"/>` : ""; })).join("");
  }

  function mount(host, ctx) {
    const trees = ctx.trees || T.treesFor(), ids = Object.keys(trees), first = (id) => trees[id].skills[0]?.id;
    const at = { tree: trees[ctx.tree] ? ctx.tree : ids[0], backLabel: ctx.backLabel || "Back", taking: false, note: "" }; at.skill = first(at.tree);
    const go = (id) => { Object.assign(at, { tree: id, skill: first(id), taking: false, note: "" }); draw(`[data-tree="${id}"]`); };
    const pick = (id) => { Object.assign(at, { skill: id, taking: false, note: "" }); draw(`[data-skill="${id}"]`); };
    const learn = () => {
      const r = T.buy(ctx.account(), at.tree, at.skill, { trees, choice: host.querySelector("[data-seat-pick], [data-mantle-pick]")?.value || null });
      if (r.account) ctx.setAccount(r.account);
      at.note = r.error || `${trees[at.tree].skills.find((k) => k.id === at.skill).name}: rank ${T.rankOf(r.account, at.skill)}.`;
      draw(`[data-learn]:not(:disabled)`, `[data-skill="${at.skill}"]`);
    };
    const take = (what) => {
      at.taking = what === "ask"; at.note = "";
      if (what === "yes") { const r = T.respec(ctx.account(), at.tree, { trees }); if (r.account) ctx.setAccount(r.account); at.note = r.error || `${refund(r, trees[at.tree], trees)} back.`; }
      draw(at.taking ? `[data-take="no"]` : `[data-skill="${at.skill}"]`);
    };
    // What a purchase or a refund did is said in a place that is never redrawn, or a screen reader would miss it.
    host.innerHTML = `<p class="cc-sr" role="status"></p><div style="display:contents"></div>`;
    const [said, stage] = host.children;
    function draw(...focus) {
      const scroll = host.querySelector(".cc-skills")?.scrollTop || 0;
      said.textContent = at.note; stage.innerHTML = html(ctx.account(), trees, at);
      const el = host.querySelector(".cc-skills"), on = (sel, fn) => host.querySelectorAll(sel).forEach((b) => { b.onclick = () => fn(b); });
      el.scrollTop = scroll;
      const choice = host.querySelector("[data-mantle-pick]");
      if (choice) {
        const learnButton = host.querySelector("[data-learn]");
        learnButton.disabled = true;
        choice.onchange = () => { learnButton.disabled = !choice.value; };
      }
      on("[data-tree]", (b) => go(b.dataset.tree)); on("[data-skill]", (b) => pick(b.dataset.skill)); on("[data-learn]", learn); on("[data-take]", (b) => take(b.dataset.take)); on("#ccSkillsBack", () => ctx.back());
      el.onkeydown = (e) => {   // the screen keeps its own keys, so the battle under it never hears them
        e.stopPropagation(); if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest("select")) return;
        const step = { q: -1, e: 1 }[e.key.toLowerCase()];
        if (step) { e.preventDefault(); return go(ids[(ids.indexOf(at.tree) + step + ids.length) % ids.length]); }
        if (e.key === "Escape") { e.preventDefault(); return ctx.back(); }
        const all = [...host.querySelectorAll("[data-skill]")], i = all.indexOf(e.target.closest("[data-skill]")), by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
        if (i >= 0 && by) { e.preventDefault(); pick(all[(i + by + all.length) % all.length].dataset.skill); }
        else if (i >= 0 && (e.key === "ArrowDown" || e.key === "ArrowUp")) {   // the nearest skill in the row below or above
          const r = all[i].getBoundingClientRect(), way = e.key === "ArrowDown" ? 1 : -1, rows = all.map((b) => [b, b.getBoundingClientRect()]).filter(([, q]) => (q.top - r.top) * way > 8);
          const best = rows.sort((x, y) => Math.abs(x[1].top - r.top) - Math.abs(y[1].top - r.top) || Math.abs(x[1].left - r.left) - Math.abs(y[1].left - r.left))[0];
          e.preventDefault(); if (best) pick(best[0].dataset.skill);
        }
      };
      const join = () => lines(host, ctx.account(), trees[at.tree]);
      if (trees[at.tree].skills.some((k) => k.requires.skills.length)) { join(); new ResizeObserver(join).observe(host.querySelector(".cc-skills-tree")); }   // and again when a font or the window moves the skills
      (focus.map((s) => host.querySelector(s)).find(Boolean) || el).focus({ preventScroll: true });
    }
    draw();
  }
  return { card, needs, stateOf, html, mount };
});
