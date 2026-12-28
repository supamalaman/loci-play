"use strict";
// Loci · Random Battle: the browser-only start page (tools/web-build). Pick a character, check your inventory, fight a
// random battle. Reuses the game as it ships: ConceptCombatUI.mount + quickBattle() for the fight, the Loot/Account
// modules and the same save keys for gear. Nothing in the game itself changes.
(() => {
  const CHAR_KEY = "loci:combat:character", ACCOUNT_KEY = "loci:combat:account:v1", PICK_KEY = "loci:web:pick", PROFILE_KEY = "loci:combat:profile", DECK_OPEN_KEY = "loci:web:deck-open", TOWN_KEY = "loci:web:town-builds";
  // Who a new player can pick. Paladin first (Mala, 2026-10-31). Badge, tagline and sky are flavour only: the ability lines
  // come from the game data (classes-data.js).
  const ROSTER = [
    ["paladin", "Oathsworn", "An oath kept makes every blow burn brighter.", "day"],
    ["knight", "Guardian", "Armoured guard with a lance.", "day"],
    ["barbarian", "Brawler", "Hurt it, and it hits back harder.", "storm"],
    ["rogue", "Thief", "Cuts, steals and slips away.", "night"],
    ["wizard", "Caster", "Spells written in code.", "astral"],
    ["samurai", "Duelist", "Waits for the perfect moment.", "storm"],
    ["treasure_hunter", "Relic Hunter", "Finds the gold and keeps it.", "day"],   // the Ranger's seat (Mala, 2026-11-15, R-20261115-57); the Ranger stays in the full game's setup
    ["cleric", "Vowkeeper", "Vows and favours between allies.", "astral"],
    ["ninja", "Shadow", "Strikes from hiding.", "night"],
    ["monkey_king", "Trickster", "Trickster with a staff.", "astral"],
    ["medusa", "Gorgon", "A gaze that holds you still.", "night"],
    ["warden", "Defender", "Walls that bend and hold.", "day"],
    ["cyph", "Lyricist", "Bars that land, and a careful hand at the counter.", "night"],   // the 13th seat; nobody leaves (Mala, 2026-11-22, R-20261122-64)
    ["greek_hero", "Greek Hero", "Converts what he cannot control.", "day"],   // the 14th seat (cursor-stoicism-greek-hero-spec GH1); nobody leaves
  ];
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const Content = window.ConceptCombatContent, Classes = window.ConceptCombatClassData?.classes || {};
  const Loot = window.ConceptCombatLoot, Account = window.ConceptCombatAccount, UI = window.ConceptCombatUI;
  const roster = ROSTER.filter(([id]) => Content?.characters?.[id]);
  // Fighters as the player left them in town (R-20261226-53), one record each, kept only where it differs from the stock fighter: a changed
  // build, or someone outside the fourteen, who then gets a card of their own at the end of the roster (the last one chosen).
  const stock = (id) => { const ch = Content.characters[id], config = ch.configs?.[0] || ch; return { classId: id, primary: ch.primary || config.primary, secondary: ch.secondary ?? config.secondary ?? "", lens: { ...(ch.lens || config.lens || {}) } }; };
  const seated = (id) => roster.some(([k]) => k === id);
  const townBuilds = () => { const all = read(TOWN_KEY, null); return all && typeof all === "object" ? all : {}; };
  const townBuild = (id) => { const b = townBuilds()[id]; return b && Content?.characters?.[id] && b.classId === id && Content.concepts?.[b.primary] && (!b.secondary || Content.concepts[b.secondary]) ? b : null; };
  const seats = () => [...roster, ...Object.keys(townBuilds()).filter((id) => !seated(id) && townBuild(id)).map((id) => [id, "From town", "The fighter you chose in town.", "day"])];
  let pick = seats().some(([id]) => id === read(PICK_KEY, "")) ? read(PICK_KEY, "") : roster[0]?.[0];
  let game = null, saveBroken = false, inTown = false;

  const art = (id) => { const ch = Content.characters[id]; const p = UI?.portraitSource?.({ sprite: ch?.sprite }); return p?.idle || `combat/sprites/${ch?.sprite || id}/idle.png`; };

  // ── account (the game's own save; only read here, written only when you equip) ──
  function loadAccount() {
    const bytes = localStorage.getItem(ACCOUNT_KEY);
    if (bytes === null) return null;   // no save at all: a new player, not a broken one
    let raw;   // read() cannot tell unparseable bytes from a parsed null, so this key parses here
    try { raw = JSON.parse(bytes); } catch { console.warn("Could not read the save: not valid JSON"); saveBroken = true; return null; }
    if (!raw) return null;   // valid JSON with no save in it (null, 0, false): a new player, not a broken one
    try { saveBroken = false; return Loot.withBags(Account.deserialize(raw)); } catch (e) { console.warn("Could not read the save", e); saveBroken = true; return null; }
  }
  const saveAccount = (a) => write(ACCOUNT_KEY, Account.serialize(a));
  function openFamiliars() {
    const picker = window.ConceptCombatFamiliarPicker, data = window.ConceptCombatSummonData;
    const preview = () => {
      const account = Account.fromLegacyProfile(read(PROFILE_KEY, null), { name: "Warden", choose: true });
      if (account.familiars?.done !== false) return account;
      // Quick Battle seats Mitsuko before the first fight. Preview the same roster without creating a save.
      return Account.buyFamiliar(account, "mitsuko").account || account;
    };
    return picker.open({
      trigger: $("familiarOpen"),
      getAccount: () => {
        const account = loadAccount();
        return account || (saveBroken ? null : preview());
      },
      data, portrait: (sprite) => UI.portraitSource({ sprite }).idle,
      conceptName: (id) => Content.concepts[id]?.name || id,
      save: (account) => {
        try {
          localStorage.setItem(ACCOUNT_KEY, JSON.stringify(Account.serialize(account)));
          return true;
        } catch { return false; }
      },
    });
  }

  // ── start screen ──
  const skyUrl = (sky) => `url('combat/sprites/sky/${sky}.png')`;   // single quotes: it goes inside a style="" attribute
  const entry = (id) => seats().find(([k]) => k === id);
  function renderRoster() {
    $("roster").innerHTML = seats().map(([id, , tag, sky]) => {
      const ch = Content.characters[id];
      return `<button type="button" class="pk-char${id === pick ? " is-picked" : ""}" data-pick="${id}" aria-pressed="${id === pick}" style="--sky:${skyUrl(sky)}">
        <img src="${esc(art(id))}" alt="" loading="lazy"><b>${esc(ch.name)}</b><small>${esc(tag)}</small></button>`;
    }).join("");
    $("roster").querySelectorAll("[data-pick]").forEach((b) => b.onclick = () => {
      if (b.dataset.pick === pick) return;
      pick = b.dataset.pick; write(PICK_KEY, pick); renderRoster(); renderDetail(true);
      $("roster").querySelector(`[data-pick="${pick}"]`)?.focus();
      if (window.matchMedia("(max-width: 760px)").matches) $("hero").scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }
  function renderDetail(animate = false) {
    const ch = Content.characters[pick], cls = Classes[pick] || {}, ab = cls.abilities || {}, [, badge, tag, sky] = entry(pick);
    const concept = (id) => Content.concepts?.[id]?.name || id;
    const built = townBuild(pick) || ch;   // the concepts they fight with
    const prim = concept(built.primary), sec = built.secondary ? concept(built.secondary) : "";
    const rows = [[prim, ab.primaryBasic], [prim, ab.primaryRefined], [sec, ab.secondaryBasic], [sec, ab.secondaryRefined]].filter(([, l]) => l);
    const split = (l) => { const i = l.indexOf(":"); return i < 0 ? [l, ""] : [l.slice(0, i), l.slice(i + 1).trim()]; };
    const ult = typeof cls.merge === "string" ? split(cls.merge) : null;
    const cap = (t) => t ? t[0].toUpperCase() + t.slice(1) : t;
    $("hero").style.setProperty("--sky", skyUrl(sky));
    const img = $("heroArt"); img.src = art(pick);
    if (animate) { img.classList.remove("is-in"); void img.offsetWidth; img.classList.add("is-in"); }
    $("detail").innerHTML = `<div class="pk-name">${esc(ch.name)}<span class="pk-badge">${esc(badge)}</span></div>
      <div class="pk-concepts"><b>${esc(prim)}</b>${sec ? ` + <b>${esc(sec)}</b>` : ""}</div>
      <p class="pk-tagline">${esc(tag)}</p>
      ${rows.length ? `<ul class="pk-abilities">${rows.map(([c, l]) => { const [n, t] = split(l); return `<li><b><i>${esc(c)}</i>${esc(n)}</b>${esc(cap(t))}</li>`; }).join("")}</ul>`
        : `<p class="pk-concepts">Abilities come from ${esc(prim)}${sec ? ` and ${esc(sec)}` : ""}: open Techniques in battle to see them.</p>`}
      ${ult ? `<div class="pk-ult"><span>Ultimate</span><div><b>${esc(ult[0])}</b>${ult[1] ? `: ${esc(cap(ult[1]))}` : ""}</div></div>` : ""}`;
    const a = loadAccount();
    $("record").innerHTML = saveBroken ? "Your save could not be read" : a ? `Level <b>${a.level}</b> · ${a.wins}/${a.battles} won · ${a.seeds} Seeds` : "New player · level <b>1</b>";
    const gear = a ? new Set(a.gear.owned || []).size : 0;
    $("invCount").textContent = gear ? `${gear} piece${gear === 1 ? "" : "s"} of gear` : "win battles to find gear";
    for (const id of ["fight", "forum", "town", "events"]) { $(id).disabled = saveBroken; $(id).title = saveBroken ? "Playing now would start a new save over the one that could not be read." : ""; }
  }

  // ── inventory: equip the gear you have won ──
  const SLOTS = ["head", "body", "feet", "tool", "charm"];
  const GHOST = { head: "hardHat", body: "rainJacket", feet: "steelToeBoots", tool: "pruningSaw", charm: "fieldNotebook" };   // faded silhouettes in empty slots
  const ghost = (slot) => `<img class="pk-icon pk-ghost" src="combat/sprites/items/${GHOST[slot]}.png" alt="" loading="lazy" onerror="this.style.visibility='hidden'">`;
  const icon = (id) => `<img class="pk-icon" src="combat/sprites/items/${encodeURIComponent(id)}.png" alt="" loading="lazy" onerror="this.style.visibility='hidden'">`;
  function renderInventory() {
    const a = loadAccount(), E = Loot.data.equipment, Cons = Loot.data.consumables || {};
    if (!a) { $("invBody").innerHTML = `<h3>Wearing</h3><div class="pk-slots">${SLOTS.map((slot) => `<div class="pk-slot"><span class="pk-slot-name">${slot}</span>${ghost(slot)}<small>empty</small></div>`).join("")}</div><h3>Gear bag</h3><p class="pk-empty-bag">Nothing yet. Win battles to find gear, then equip it here.</p><div id="pkCards"></div>`; renderCards(); return; }
    const eq = a.gear.equipped || {}, owned = [...new Set(a.gear.owned || [])].filter((id) => E[id]);
    const worn = SLOTS.map((slot) => { const id = eq[slot], it = id && E[id];
      return it ? `<div class="pk-slot is-worn" title="${esc(it.text || "")}"><span class="pk-slot-name">${slot}</span>${icon(id)}<b class="r-${esc(it.rarity)}">${esc(it.name)}</b><button type="button" data-unequip="${slot}" aria-label="Remove ${esc(it.name)}">Remove</button></div>`
        : `<div class="pk-slot"><span class="pk-slot-name">${slot}</span>${ghost(slot)}<small>empty</small></div>`; }).join("");
    const bag = owned.filter((id) => eq[E[id].slot] !== id && !(Loot.enshrined && Loot.enshrined(a, id))).sort((x, y) => E[x].slot.localeCompare(E[y].slot) || E[x].name.localeCompare(E[y].name));
    const bagRows = bag.map((id) => { const it = E[id];
      return `<div class="pk-item">${icon(id)}<div><b class="r-${esc(it.rarity)}">${esc(it.name)}</b><span class="pk-meta">${esc(it.slot)} · ${esc(it.rarity)}</span><small>${esc(it.text || "")}</small></div><button type="button" data-equip="${esc(id)}" aria-label="Equip ${esc(it.name)}">Equip</button></div>`; }).join("");
    const stash = Object.entries(a.stash || {}).filter(([id, n]) => n > 0 && Cons[id]);
    const stashRows = stash.map(([id, n]) => `<div class="pk-item">${icon(id)}<div><b>${esc(Cons[id].name)}</b><span class="pk-meta">×${n}</span><small>${esc(Cons[id].text || "")}</small></div></div>`).join("");
    $("invBody").innerHTML = `<h3>Wearing</h3><div class="pk-slots">${worn}</div>
      <h3>Gear bag</h3>${bagRows || `<p class="pk-empty-bag">No spare gear. Win battles to find more.</p>`}
      ${stashRows ? `<h3>Battle items · in your stash</h3>${stashRows}` : ""}
      <div id="pkCards"></div>`;
    renderCards();
    const after = (sel) => { renderInventory(); ($("invBody").querySelector(sel) || $("invClose")).focus(); };
    $("invBody").querySelectorAll("[data-equip]").forEach((b) => b.onclick = () => { const id = b.dataset.equip, r = Loot.equip(loadAccount(), id); if (r.ok) saveAccount(r.account); after(`[data-unequip="${E[id].slot}"]`); });
    $("invBody").querySelectorAll("[data-unequip]").forEach((b) => b.onclick = () => { const r = Loot.unequip(loadAccount(), b.dataset.unequip); if (r.ok) saveAccount(r.account); after("[data-equip]"); });
  }
  // ── Battle cards: the game's deck menu (Field Kit "Battle deck"), under the gear bag (plan ~/loci-orbit/claude/cards-art/PLAN-1b.md rev 2) ──
  // Opening this writes NOTHING: the starter gift is worked out in memory (CardsUI.inventoryTab) and the save is written only from a deck action, like equip.
  function cardsAccount() {   // the save; for a player with no save at all, the account the game itself would build (ui.js: fromLegacyProfile); null when a save exists but cannot be read
    if (localStorage.getItem(ACCOUNT_KEY) === null) { try { return Loot.withBags(Account.fromLegacyProfile(read(PROFILE_KEY, null), { name: "Warden" })); } catch (e) { console.warn("Could not build a starting account", e); return null; } }
    return loadAccount();
  }
  function renderCards() {
    const host = $("pkCards"), CUI = window.ConceptCombatCardsUI; if (!host) return;
    if (!CUI?.inventoryTab) { host.hidden = true; return; }
    const acct = cardsAccount();
    if (!acct) { host.innerHTML = `<h3>Battle cards</h3><p class="pk-empty-bag">Your save could not be read, so cards are switched off to keep it from being overwritten.</p>`; return; }
    const el = document.activeElement, kept = el && host.contains(el) ? (el.dataset.deckAdd ? `[data-deck-add="${el.dataset.deckAdd}"]` : el.dataset.deckRemove != null ? `[data-deck-remove="${el.dataset.deckRemove}"]` : "summary") : null;   // keep focus where it was after the redraw
    const tab = CUI.inventoryTab({ account: () => acct, classId: pick, className: Content.characters[pick]?.name || pick, open: read(DECK_OPEN_KEY, false) === true,
      setAccount: (next) => saveAccount(next), rerender: renderCards, flash: (t) => { const p = host.querySelector(".pk-card-flash"); if (p) p.textContent = t; },
      onToggle: (o) => write(DECK_OPEN_KEY, !!o) });
    host.innerHTML = `<h3>Battle cards</h3>${tab.html}<p class="pk-card-flash" role="status"></p>`;
    CUI.wire(host, tab.ctx);
    if (kept) { const t = host.querySelector(kept); (t && !t.disabled ? t : host.querySelector("summary"))?.focus(); }   // a card whose last copy went into the deck is disabled and cannot take focus: use the summary
  }
  function openInventory() { renderInventory(); $("inventory").hidden = false; $("invClose").focus(); }
  function closeInventory() { $("inventory").hidden = true; renderDetail(); $("invOpen").focus(); }

  // ── the fight: a fresh game each battle, so it reads the save as it is now ──
  function selectCharacter(id) {   // the same record the game's own character picker saves (ui.js selectMain)
    write(CHAR_KEY, townBuild(id) || stock(id));
  }
  let lastStart = "quickBattle";   // Again replays the button that started this fight
  function fight(how = "quickBattle") {
    lastStart = how;
    loadAccount(); if (saveBroken) { renderDetail(); return; }
    selectCharacter(pick);
    if (game) { game.destroy(); game = null; }
    $("start").hidden = true; $("battle").hidden = false;
    inTown = how === "town"; $("battleKind").textContent = inTown ? "town" : "random battle";
    try {
      game = UI.mount($("duelHost"), { onExit: home, town: inTown, secretAgain: true });
      if (inTown) return;   // the town is the first screen; what it opens is the game's own business
      if (how === "surfaceBattle") game.surfaceBattle();   // Forum (FORUM.md section 5; the main button, R-20261114-25)
      else if (how.event) { $("battleKind").textContent = EVENTS.list().find((e) => e.id === how.event).name; game.openEvent(how.event, home); }   // the game's own way into each; closing Malaman's story comes back here
      else game.quickBattle();   // Advanced Mode (the map battle)
    } catch (e) {
      console.error("Battle failed to start", e);
      $("duelHost").innerHTML = `<pre class="pk-error">The battle failed to start: ${esc(e?.stack || e)}</pre>`;
    }
  }
  // Who the player is in town, read off the game's own record: the front page shows and starts that fighter next.
  function keepTown() {
    if (!inTown) return;
    const now = read(CHAR_KEY, null); if (!now || !Content.characters[now.classId]) return;
    const same = seated(now.classId) && JSON.stringify([now.primary, now.secondary || "", now.lens || {}]) === JSON.stringify(((d) => [d.primary, d.secondary, d.lens])(stock(now.classId)));
    const all = Object.fromEntries(Object.entries(townBuilds()).filter(([id]) => id !== now.classId && (seated(id) || seated(now.classId))));   // one guest at a time
    write(TOWN_KEY, same ? all : { ...all, [now.classId]: now });
    pick = now.classId; write(PICK_KEY, pick);
  }
  window.addEventListener?.("pagehide", keepTown);   // a tab closed in town, or the reload after a save is brought in
  const townShown = () => !!$("duelHost").querySelector(".cc-places");
  function backToTown() { for (let i = 0; i < 4 && !townShown() && game.backOut(); i++); }   // a result goes to the room it was picked in, then to the town
  function home() {
    keepTown(); inTown = false;
    if (game) { game.destroy(); game = null; }
    $("duelHost").innerHTML = "";
    $("battle").hidden = true; $("start").hidden = false;
    renderRoster(); renderDetail();
  }
  // The game's own buttons lead to its full menus; on this page they lead back here or into the next fight.
  // In town they are the game's own again, and only the two that leave ("← Library", "Back to the main menu") are turned: to the town.
  $("duelHost").addEventListener("click", (ev) => {
    const b = ev.target.closest("button"); if (!b) return;
    const again = b.dataset.cmd === "again", leave = b.dataset.cmd === "exit" || b.dataset.cmd === "menu" || b.id === "ccExit";   // "menu": the Boss Rush's Back to the main menu, which here is the fighters
    if (!again && !leave || inTown && b.dataset.cmd !== "exit" && b.dataset.cmd !== "menu") return;
    ev.preventDefault(); ev.stopImmediatePropagation();
    if (inTown) return backToTown();
    again ? fight(lastStart) : home();
  }, true);
  new MutationObserver(() => {   // say "Fighters" where the game says "Library" or "the main menu"
    $("duelHost").querySelectorAll('button[data-cmd="exit"]').forEach((b) => { if (/Library/.test(b.textContent)) b.textContent = b.textContent.replace("Library", inTown ? "Town" : "Fighters"); });
    $("duelHost").querySelectorAll('button[data-cmd="menu"]').forEach((b) => { if (/the main menu/.test(b.textContent)) b.textContent = b.textContent.replace("the main menu", inTown ? "town" : "the fighters"); });
  }).observe($("duelHost"), { childList: true, subtree: true });

  $("fight").onclick = () => fight("quickBattle");
  $("forum").onclick = () => fight("surfaceBattle");
  $("town").onclick = () => fight("town");
  // Every event this build carries, in one list (Mala, R-20261226-54; combat/events/events.js). tools/web-build/public-fights.json says which sealed fight that is.
  // No account goes in: a beaten sealed fight can be fought again here, as it always could, and nothing else on this page leads to it.
  const EVENTS = window.ConceptCombatEvents;
  $("events").onclick = () => EVENTS.open({ onPick: (id) => fight({ event: id }) });
  $("invOpen").onclick = openInventory;
  if (window.ConceptCombatFamiliarPicker) $("familiarOpen").onclick = openFamiliars;
  $("invClose").onclick = closeInventory;
  $("inventory").addEventListener("click", (ev) => { if (ev.target === $("inventory")) closeInventory(); });
  $("leave").onclick = home;
  // On screen for the Tab trap: Chrome still reports layout boxes for what sits inside a CLOSED <details>, so a control inside one is hidden unless it is that details' own summary.
  const onScreen = (el) => !(el.matches("summary") ? el.parentElement?.parentElement : el).closest?.("details:not([open])") && el.getClientRects().length > 0;
  document.addEventListener("keydown", (ev) => {
    if ($("inventory").hidden) return;
    if (ev.key === "Escape") return closeInventory();
    if (ev.key !== "Tab") return;
    const f = [...$("inventory").querySelectorAll("button:not([disabled]), summary")].filter(onScreen); if (!f.length) return;   // only what is on screen: a closed deck menu hides its buttons
    if (ev.shiftKey && document.activeElement === f[0]) { ev.preventDefault(); f[f.length - 1].focus(); }
    else if (!ev.shiftKey && document.activeElement === f[f.length - 1]) { ev.preventDefault(); f[0].focus(); }
  });
  // ── Access AC4: the phone menu (specs/ACCESS.md, AC4; loop 1a19e114a79). CSS shows the Menu button at 760 px and under only. ──
  // Each row presses the page's own control, so a row can never do what its button would not (the save guard included).
  const MENU_GO = {
    forum: () => $("forum").click(),
    fight: () => $("fight").click(),
    town: () => $("town").click(),
    events: () => $("events").click(),
    inventory: () => openInventory(),
    cards: () => { openInventory(); const c = $("pkCards"); c?.scrollIntoView({ block: "start" }); c?.querySelector("summary")?.focus(); },
    roster: () => { $("pickTitle").scrollIntoView({ block: "start" }); $("roster").querySelector(`[data-pick="${pick}"]`)?.focus({ preventScroll: true }); },
  };
  const menuRows = () => [...$("phoneMenu").querySelectorAll("[data-go]")].filter((b) => !b.hidden);
  function openMenu() {
    menuRows().forEach((b) => { const twin = { forum: "forum", fight: "fight", town: "town", events: "events" }[b.dataset.go]; if (twin) { b.disabled = $(twin).disabled; b.title = $(twin).title; } });
    $("phoneMenu").hidden = false; $("menuOpen").setAttribute("aria-expanded", "true");
    menuRows().find((b) => !b.disabled)?.focus();
  }
  function closeMenu(back = true) {
    $("phoneMenu").hidden = true; $("menuOpen").setAttribute("aria-expanded", "false");
    if (back) $("menuOpen").focus();
  }
  $("menuOpen").onclick = openMenu;
  $("phoneMenu").addEventListener("click", (ev) => {
    if (ev.target === $("phoneMenu")) return closeMenu();   // a tap outside the sheet
    const row = ev.target.closest("[data-go]"); if (!row || row.disabled) return;
    closeMenu(false); MENU_GO[row.dataset.go]();
  });
  document.addEventListener("keydown", (ev) => {
    if ($("phoneMenu").hidden) return;
    if (ev.key === "Escape") return closeMenu();
    if (ev.key !== "Tab") return;
    const f = menuRows().filter((b) => !b.disabled); if (!f.length) return;
    if (ev.shiftKey && document.activeElement === f[0]) { ev.preventDefault(); f[f.length - 1].focus(); }
    else if (!ev.shiftKey && document.activeElement === f[f.length - 1]) { ev.preventDefault(); f[0].focus(); }
  });
  // ── the update bar (Mala, 2026-11-01): the same ticker the Mac app shows; the build's version.json says what is published ──
  function reloadForUpdate() {
    if (inTown && townShown() || $("battle").hidden || window.confirm("Reload Loci? Your current battle will end.")) location.reload();
  }
  async function refreshVersion() {
    const U = self.ConceptCombatUpdate; if (!U) return;
    const v = await U.check(); if (!v.running) return;
    document.querySelectorAll("[data-version]").forEach((el) => { el.textContent = `v${v.running}`; });
    const t = $("updateTicker"); if (!t) return;
    t.hidden = !v.updateReady;
    if (v.updateReady) { t.textContent = `Update available: Loci ${v.staged} is ready (you are on ${v.running}) · Reload to install`; t.onclick = reloadForUpdate; }
  }
  refreshVersion(); setInterval(refreshVersion, 60000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refreshVersion(); });
  if (!roster.length) { $("detail").innerHTML = `<p class="pk-error">The character list did not load.</p>`; return; }
  renderRoster(); renderDetail();
})();
