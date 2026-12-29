"use strict";
// Every event under one menu (Mala, R-20261226-54): the fights and stories outside the ordinary modes, one list everywhere.
// The Redux front page and its phone menu, the app's home page (all through open) and the town's Events building (rooms) read LIST.
// TO ADD AN EVENT: one line here, and in ui.js ROOMS the call that starts it. An event this build doesn't carry isn't listed.
//   id: ui.js openRoom and openEvent know it. has(g): this build carries it; g is the page's globals. art: a picture in web/combat/sprites, or none for a "?".
//   done(g, account): true when there is nothing new in it; the row says so and can't be pressed.
//   list(account)          → the events this build carries, each with done worked out. No account: nothing is done (Redux, where a beaten sealed fight has no other door)
//   has(id), rooms()       → for the town: is it here, and its [id, name, note] rows
//   open({ account, onPick(id) }) → the menu, over the page; Escape, Close or a click outside shuts it
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(root);
  else root.ConceptCombatEvents = factory(root);
})(typeof self !== "undefined" ? self : globalThis, function (g) {
  const LIST = [
    { id: "secret", name: "Secret Warrior", note: "A sealed fight", has: (g) => !!g.ConceptCombatUI?.featuredSecret,
      done: (g, a) => !!a && !!g.ConceptCombatAccount?.secretsOf?.(a).includes(g.ConceptCombatUI.featuredSecret.ENCOUNTER) },   // beaten: nothing new until the next one ships (Mala, 2026-10-29)
    { id: "bossRush", name: "Boss Rush", note: "Omega threats, one after another", art: "frogan/idle", has: (g) => !!g.ConceptCombatBossRush },
    { id: "invasion", name: "The Invasion", note: "A thief at the edge of the galaxy", art: "supernova/idle", has: (g) => !!g.ConceptCombatInvasion },
    { id: "christmas", name: "Christmas Event", note: "The Christmas Villain and his daughter", art: "christmas-villain/face-neutral", has: (g) => !!g.ConceptCombatChristmas },
    { id: "cataclysm", name: "Protect Pip", note: "Guard him on his research trip", art: "pip/portrait-neutral", has: (g) => !!g.ConceptCombatCataclysm },
    { id: "story", name: "Malaman's story", note: "Read it scene by scene", art: "malaman-teen/idle", has: (g) => !!g.ConceptCombatStoryUI },
  ];
  const SOON = "Coming soon...";
  const has = (id) => !!LIST.find((e) => e.id === id)?.has(g);
  const list = (account = null) => LIST.filter((e) => e.has(g)).map(({ id, name, note, art, done }) => { const over = !!done?.(g, account); return { id, name, note: over ? SOON : note, art, done: over }; });
  const rooms = () => LIST.map((e) => [e.id, e.name, e.note]);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  function open({ account = null, onPick }) {
    const menu = document.createElement("dialog"); menu.className = "cc-events"; menu.setAttribute("aria-labelledby", "ccEventsTitle");
    menu.innerHTML = `<header><h2 id="ccEventsTitle">Events</h2><button type="button" class="cc-events-close">Close</button></header><div class="cc-events-list">${list(account).map((e) => `<button type="button" class="cc-event" data-event="${e.id}"${e.done ? " disabled" : ""}><span class="cc-event-art">${e.art ? `<img alt="" src="combat/sprites/${e.art}.png">` : "?"}</span><span><b>${esc(e.name)}</b><small>${esc(e.note)}</small></span></button>`).join("")}</div>`;
    const shut = () => { menu.close(); menu.remove(); };   // closing gives the keyboard back to the button that opened it: a dialog does that itself
    menu.addEventListener("cancel", (e) => { e.preventDefault(); shut(); });
    menu.addEventListener("click", (e) => { const row = e.target.closest(".cc-event"); if (row) { shut(); return onPick(row.dataset.event); } if (e.target === menu || e.target.closest(".cc-events-close")) shut(); });
    document.body.append(menu); menu.showModal(); menu.querySelector(".cc-event:not([disabled])")?.focus();
    return menu;
  }
  return { LIST, list, has, rooms, open };
});
