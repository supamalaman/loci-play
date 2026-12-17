"use strict";
// The same account roster and dialog for Rituals, Field Kit and Random Battle.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("../account/account.js"), require("../dream/enemy-dreams-data.js"));
  else root.ConceptCombatFamiliarPicker = factory(root.ConceptCombatAccount, root.ConceptCombatEnemyDreams);
})(typeof self !== "undefined" ? self : this, function (Account, Dreams) {
  const dreamPrefix = "enemyDream:";
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
  const title = (id) => String(id || "").replace(/[-_]/g, " ").replace(/^\w/, (char) => char.toUpperCase());

  function offer(account, id, gate) {
    if (!account.familiars) return { state: "token", label: "Familiar tokens unavailable on this save" };
    // Deed unlocks (claude-cat-owl-unlock-spec CO2): a locked row shows the deed beside the gate (T12).
    const deed = Account.familiarDeeds?.[id];
    if (deed) {
      if (account.level < gate) return { state: "level", label: `Opens at level ${gate} with a token, or free: ${deed.hint}.` };
      const { error } = Account.buyFamiliar(account, id);
      if (error) return { state: "token", label: `${account.familiars.tokens ? error : "Need a familiar token"}, or free: ${deed.hint}.` };
      return { state: "choose", label: "Choose · 1 token" };
    }
    if (account.level < gate) return { state: "level", label: `Opens at level ${gate}` };
    const { error } = Account.buyFamiliar(account, id);
    return error
      ? { state: "token", label: account.familiars.tokens ? error : "Need a familiar token" }
      : { state: "choose", label: "Choose · 1 token" };
  }

  function roster(account, data) {
    if (!account) return [];
    const owned = new Set(account.unlocked);
    const scheduled = new Map(Account.benefitOrder.map((row) => [row.id, row]));
    const legacyLevels = new Map(account.order.map((id, index) => [id, Account.rules.unlockLevels[index]]));
    const loadout = Account.loadoutOf ? Account.loadoutOf(account) : null;   // S5: null = this save brings every familiar it has met
    const fallback = isFallback(account, loadout);
    const ids = new Set(["raven", ...scheduled.keys(), ...(account.familiars ? Object.keys(Account.familiarGates) : []), ...owned]);   // FW1: token-only familiars (gated by id, outside benefitOrder) are offered to token accounts
    if (account.exiles?.aziza?.status === "housed") ids.add("aziza");
    return [...ids].flatMap((id) => {
      const def = data.summons[id];
      if (!def) return [];
      if (def.tenantOnly) {
        const tenant = account.exiles?.[id];
        if (tenant?.status !== "housed") return [];
        return [{ id, def, role: data.attitudes[def.attitude]?.label, state: "met",
          why: def.identity, label: data.azizaStageLine(tenant.coherence) }];
      }
      const met = owned.has(id), entry = scheduled.get(id);
      const gate = account.familiars ? Account.familiarGates[id] : legacyLevels.get(id);
      if (!met && gate == null) return [];
      const rating = def.rating ?? (entry?.starter ? 1 : 1 + Number(!!def.trueForm) + Number(!!def.maxForm));
      const details = { id, def, rating, role: data.attitudes[def.attitude]?.label, why: entry?.why || Account.familiarWhy(id) || def.identity };
      if (met && loadout && Account.familiarGates[id] != null) {   // S5: a capped account's met token familiars are in or out of the loadout
        const inLoadout = loadout.includes(id);
        if (inLoadout && fallback) return [{ ...details, state: "loadout", label: "In loadout while it is empty" }];   // comes along by default: nothing to take out
        return [{ ...details, state: inLoadout ? "loadout" : "met", label: inLoadout ? "In loadout" : "Met · not in loadout", toggle: true, inLoadout }];
      }
      if (met) return [{ ...details, state: "met", label: entry?.starter ? (loadout ? "Met · free starter · always with you" : "Met · free starter") : loadout ? "Met · always with you" : "Met" }];
      if (!account.familiars) return [{ ...details, state: "level", label: `Opens at level ${gate}` }];
      return [{ ...details, ...offer(account, id, gate) }];
    });
  }

  function dreamRoster(account) {
    if (!account) return [];
    const owned = new Set(account.unlocked);
    return Object.entries(Account.dreamGates).sort((a, b) => a[1] - b[1]).flatMap(([key, gate]) => {
      const def = Dreams.monsters[key];
      if (def?.status !== "ready" || def.broodOnly) return [];
      const id = `${dreamPrefix}${key}`;
      const state = owned.has(id) ? { state: "met", label: "Met" } : offer(account, id, gate);
      return [{ id, def, gate, ...state }];
    });
  }

  // S5 (FAMILIARS.md section 5): the loadout a new account brings to battle. Older saves bring every familiar and show no loadout.
  function loadoutLine(account) {
    const ids = Account.loadoutOf ? Account.loadoutOf(account) : null;
    return ids ? `Loadout ${ids.length} of ${Account.rules.familiarLoadoutCap}` : "";
  }
  // An emptied loadout still brings the first owned familiar (FAMILIARS.md test 9): it is shown in, with nothing to take out.
  function isFallback(account, ids) {
    const lo = account && account.familiarLoadout;
    return !!(ids && lo && Array.isArray(lo.ids) && ids.length === 1 && !lo.ids.includes(ids[0]));
  }
  function loadoutSlots(account, data, readOnly) {
    const ids = Account.loadoutOf ? Account.loadoutOf(account) : null;
    if (!ids) return "";
    const cap = Account.rules.familiarLoadoutCap, fallback = isFallback(account, ids);
    const slots = Array.from({ length: cap }, (_, i) => ids[i]
      ? `<li data-slot="full"><span>${esc(data.summons[ids[i]]?.name || title(ids[i]))}</span>${readOnly || fallback ? "" : `<button type="button" data-familiar-loadout-off="${esc(ids[i])}" aria-label="Take ${esc(data.summons[ids[i]]?.name || title(ids[i]))} out of your loadout">Take out</button>`}</li>`
      : `<li data-slot="empty"><span>Empty slot</span></li>`).join("");
    const note = fallback ? "Your loadout is empty, so your first familiar comes along." : "You bring these to battle, plus your dreams and every familiar marked “always with you”.";
    return `<h3 id="cc-familiar-loadout-heading">Battle loadout</h3><ol class="cc-familiar-slots" aria-labelledby="cc-familiar-loadout-heading">${slots}</ol><p class="cc-familiar-loadout-note">${note}</p>`;
  }

  function summary(account, data) {
    if (!account) return "";
    const met = [...roster(account, data), ...dreamRoster(account)].filter((row) => row.state === "met" || row.state === "loadout").length;   // S5: a familiar in the loadout is met too
    const next = Account.nextUnlock(account);
    const tokens = account.familiars?.tokens;
    const milestone = next?.token ? `Next familiar token at level ${next.level}`
      : next ? `Meet ${data.summons[next.id]?.name || "your next familiar"} at level ${next.level}` : "";
    return [
      `${met} ${met === 1 ? "familiar" : "familiars"} met`,
      tokens == null ? "" : `${tokens} familiar ${tokens === 1 ? "token" : "tokens"}`,
      loadoutLine(account),
      milestone,
    ].filter(Boolean).join(" · ");
  }

  function open({ getAccount, data, portrait, conceptName, save, readOnly = "", trigger = document.activeElement }) {
    const dialog = document.createElement("dialog");
    dialog.className = "cc-familiar-picker";
    dialog.setAttribute("aria-label", "Familiars");
    dialog.innerHTML = `<header><h2>Familiars</h2><button type="button" data-familiar-close autofocus>Done</button></header>
      <p data-familiar-progress></p><p data-familiar-status role="status"></p>
      <section data-familiar-loadout></section>
      <div data-familiar-undo></div><div data-familiar-grid></div>
      <section data-familiar-dreams aria-labelledby="cc-familiar-dreams-heading" hidden>
        <h3 id="cc-familiar-dreams-heading">Dreams</h3><div data-familiar-grid></div>
      </section>`;
    const close = dialog.querySelector("[data-familiar-close]");
    const status = dialog.querySelector("[data-familiar-status]");
    const grid = dialog.querySelector("[data-familiar-grid]");
    const undo = dialog.querySelector("[data-familiar-undo]");
    const loadoutBox = dialog.querySelector("[data-familiar-loadout]");
    const dreams = dialog.querySelector("[data-familiar-dreams]");
    const dreamGrid = dreams.querySelector("[data-familiar-grid]");

    function render(message = "") {
      const account = getAccount(), rows = roster(account, data), dreamRows = dreamRoster(account);
      const last = account?.familiars?.lastPick;
      const lastRow = [...rows, ...dreamRows].find((row) => row.id === last?.id && (row.state === "met" || row.state === "loadout"));   // S5: a fresh pick may already sit in the loadout
      const canReturn = lastRow && !readOnly && !Account.returnLastPick(account).error;
      dialog.querySelector("[data-familiar-progress]").textContent = summary(account, data);
      status.textContent = message || readOnly || (account ? "" : "Your save could not be read.");
      function card({ id, def, rating, role, why, gate, state, label, toggle, inLoadout }) {
        const isDream = gate != null;
        const image = isDream ? `${def.sprite}/idle.png` : portrait(def.sprite || id);
        const names = isDream ? [def.concept] : [def.standIn?.primary, def.standIn?.secondary];
        const concepts = names.filter(Boolean).map(conceptName).join(" + ");
        const kind = isDream ? `Dream · tier ${def.beliefTier}` : [role, rating == null ? "" : `Rating ${rating}`].filter(Boolean).join(" · ");
        const context = isDream ? (state === "level" ? "" : `Level ${gate}`) : title(def.room);
        return `<article class="cc-familiar-card" data-state="${state}" data-familiar="${esc(id)}">
          <div class="cc-familiar-art">${image ? `<img src="${esc(image)}" alt="">` : ""}</div>
          <h3>${esc(def.name)}</h3><p class="cc-familiar-role">${esc(kind)}</p>
          ${isDream ? `<p class="cc-familiar-drawback"><b>${esc(def.drawback.name)}</b> · ${esc(def.drawback.text)}</p>` : why ? `<p>${esc(why)}</p>` : ""}
          <p class="cc-familiar-tags">${esc([concepts, context].filter(Boolean).join(" · "))}</p>
          ${state === "choose" && !readOnly ? `<button type="button" data-familiar-buy="${esc(id)}" aria-label="Choose ${esc(def.name)} · 1 token">${label}</button>`
            : toggle && !readOnly ? `<div class="cc-familiar-act"><strong>${esc(label)}</strong><button type="button" ${inLoadout ? `data-familiar-loadout-off="${esc(id)}"` : `data-familiar-loadout-on="${esc(id)}"`}>${inLoadout ? "Take out" : "Add to loadout"}</button></div>`
            : `<strong>${esc(state === "choose" ? "Choose between battles" : label)}</strong>`}
        </article>`;
      }
      loadoutBox.innerHTML = account ? loadoutSlots(account, data, readOnly) : "";
      loadoutBox.hidden = !loadoutBox.innerHTML;
      grid.innerHTML = rows.map(card).join("");
      dreams.hidden = dreamRows.length === 0;
      dreamGrid.innerHTML = dreamRows.map(card).join("");
      undo.innerHTML = canReturn
        ? `<button type="button" data-familiar-return>Take back ${esc(lastRow.def.name)} and recover 1 token</button><p>Available until you fight another battle.</p>`
        : "";
    }

    dialog.addEventListener("click", (event) => {
      const { familiarBuy, familiarReturn, familiarLoadoutOn, familiarLoadoutOff } = event.target.dataset;
      const slot = familiarLoadoutOn || familiarLoadoutOff;
      if (readOnly || (!familiarBuy && familiarReturn == null && !slot)) return;
      const account = getAccount();
      if (!account) return render("Your save could not be read.");
      if (slot) {   // S5: put a met familiar in or out of the loadout, between battles only (readOnly refuses it above)
        const moved = Account.setLoadout(account, slot, !!familiarLoadoutOn);
        if (moved.error || save(moved.account) === false) { render(moved.error || "Your choice could not be saved."); close.focus(); return; }
        const name = data.summons[slot]?.name || title(slot);
        render(familiarLoadoutOn ? `${name} joins your loadout.` : `${name} stays home.`);
        const again = dialog.querySelector(`[data-familiar-loadout-${familiarLoadoutOn ? "off" : "on"}="${slot}"]`);
        (again || close).focus();
        return;
      }
      const result = familiarBuy ? Account.buyFamiliar(account, familiarBuy) : Account.returnLastPick(account);
      if (result.error || save(result.account) === false) {
        render(result.error || "Your choice could not be saved.");
        close.focus();
        return;
      }
      const chosenName = familiarBuy
        ? (data.summons[familiarBuy] || Dreams.monsters[familiarBuy.slice(dreamPrefix.length)]).name
        : null;
      const returnedId = account.familiars.lastPick?.id;
      render(chosenName ? `${chosenName} joins your familiars.` : "Familiar token returned.");
      const returnedButton = [...dialog.querySelectorAll("[data-familiar-buy]")].find((button) => button.dataset.familiarBuy === returnedId);
      (undo.querySelector("button") || returnedButton || close).focus();
    });
    dialog.addEventListener("keydown", (event) => {
      event.stopPropagation();
      if (event.key === "Escape") {
        event.preventDefault();
        dismiss();
        return;
      }
      if (event.key !== "Tab") return;
      const controls = [...dialog.querySelectorAll("button:not([disabled])")];
      const edge = event.shiftKey ? controls[0] : controls.at(-1);
      if (document.activeElement !== edge) return;
      event.preventDefault();
      (event.shiftKey ? controls.at(-1) : controls[0]).focus();
    });
    function dismiss() {
      dialog.close();
      dialog.remove();
      if (trigger?.isConnected) trigger.focus();
    }
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      dismiss();
    });
    close.onclick = dismiss;
    render();
    document.body.append(dialog);
    dialog.showModal();
  }

  return { roster, dreamRoster, summary, loadoutLine, loadoutSlots, open };
});
