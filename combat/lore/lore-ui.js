"use strict";
// The lore page (gemini-thinning-lore-spec TL2; R-20261228-82, -93): what everybody knows about the Thinning, and what this player has learned.
// ui.js showLore mounts it; Arantxa keeps it (npc/keepers.js WINDOWS.lore). Opening it reads everything on it, so the town's note goes.
//   mount(host, ctx)    ctx = { account(), setAccount(a), back(), mountKeeper(host, id) }
//   notice(account)     the note for the town's header, or "" when there is nothing new
//   speak(doc, parent, stage, head, done)   Arantxa's one line after the first story scene, in the talk box (dialogue/talk-box.js); null when it can't open
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./lore.js"), require("./lore-data.js"));
  else root.ConceptCombatLoreUI = factory(root.ConceptCombatLore, root.ConceptCombatLoreData);
})(typeof self !== "undefined" ? self : this, function (Lore, Data) {
  const esc = (s) => String(s ?? "").replace(/[&<>\x22]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\x22": "&quot;" }[c]));
  const notice = (account) => Lore.unreadCount(account) ? `<button type="button" class="cc-camp-notice" data-lore-notice>Unread Lore Update</button>` : "";

  function mount(host, ctx) {
    const all = Lore.entries(ctx.account()), left = Data.ENTRIES.length - all.length, fresh = Lore.unread(ctx.account()).map((e) => e.id);
    const entry = (e) => `<section class="cc-lore-entry${fresh.includes(e.id) ? " is-new" : ""}" data-lore="${e.id}"><h4>${esc(e.title)}${fresh.includes(e.id) ? ` <i class="cc-place-new">● New</i>` : ""}</h4><p>${esc(e.text)}</p></section>`;
    const learned = all.filter((e) => !e.free);
    host.innerHTML = `<article class="cc-card cc-lore" aria-labelledby="ccLoreHead"><h2 id="ccLoreHead" tabindex="-1">Lore</h2>
      <h3 class="pn-label">What everybody knows</h3>${all.filter((e) => e.free).map(entry).join("")}
      <h3 class="pn-label">What you've learned</h3>${learned.map(entry).join("")}
      ${left ? `<p class="cc-muted" data-lore-left>${learned.length ? `${left} more to find.` : `Nothing yet. There ${left === 1 ? "is 1 entry" : `are ${left} entries`} to find.`}</p>` : ""}
      <div class="cc-row"><button type="button" id="ccLoreBack">← Back to town</button></div></article>`;
    host.querySelector("#ccLoreBack").onclick = () => ctx.back();
    if (fresh.length) ctx.setAccount(Lore.markRead(ctx.account()));
    ctx.mountKeeper?.(host, "lore");
    host.scrollTop = 0; host.querySelector("h2").focus({ preventScroll: true });
  }

  function speak(doc, parent, stage, head, done) {
    return stage.open?.(doc, parent, { className: "cc-lore-line", label: "Arantxa", reducedMotion: stage.reducedMotion, blip: stage.blip,
      lines: [{ who: "teller", text: Data.HINT }], cast: { teller: { name: "Arantxa", role: "Narrator", side: "left", head } }, on: { leave: done } }) || null;
  }
  return { mount, notice, speak };
});
