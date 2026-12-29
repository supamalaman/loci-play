"use strict";
// The Story window and its door (claude-malaman-story-spec ST1). C10: a new screen is its own file; ui.js showStory mounts it.
// One scene at a time: where, title, art, text, up to two choices, Back. The five marks under the text are the story's own
// signal, three knocks and then two, one mark a scene.
//
//   door(account)      the Story entry at the top of the Scenarios panel
//   mount(host, ctx)   ctx = { account(), setAccount(a), back(), ended() }   ended: a scene was finished, or the story was left
//   leave()            closes an open story and goes back to the menu it came from; false when none is open
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./story.js"));
  else root.ConceptCombatStoryUI = factory(root.ConceptCombatStory);
})(typeof self !== "undefined" ? self : this, function (Story) {
  const esc = (s) => String(s ?? "").replace(/[&<>\x22]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\x22": "&quot;" }[c]));
  const ID = "malaman", camp = Story.CAMPAIGNS[ID], last = camp.scenes.length - 1;
  const saveOf = (account) => Story.normalize(account.story)[ID], bookmark = (save) => camp.scenes.findIndex((s) => s.id === save.beat);
  let open = null;

  function door(account) {
    const at = bookmark(saveOf(account)), fresh = at === 0;
    return `<section class="cc-story-door" aria-labelledby="ccStoryHead"><h3 id="ccStoryHead" class="pn-label">Story</h3>
      <button type="button" id="ccStoryMalaman"><img src="${camp.face.src}" alt=""><span><b>${esc(camp.title)}</b>
        <small>${fresh ? `${camp.scenes.length} scenes to read` : `Scene ${at + 1} of ${camp.scenes.length}: ${esc(camp.scenes[at].title)}`}</small></span><i>${fresh ? "Begin" : "Continue"} →</i></button></section>`;
  }

  function mount(host, ctx) {
    close();
    let at = bookmark(saveOf(ctx.account())), resting = false, asking = false;
    const save = () => saveOf(ctx.account()), keep = (story) => ctx.setAccount({ ...ctx.account(), story });
    const $ = (q) => host.querySelector(q);
    const marks = () => `<div class="cc-story-marks" role="img" aria-label="Scene ${at + 1} of ${camp.scenes.length}">${camp.scenes.map((s, i) => `<i class="${i === at ? "is-here" : i < at ? "is-past" : ""}"></i>`).join("")}</div>`;

    function draw(focus = "h2") {
      const s = camp.scenes[at], mine = save();
      host.innerHTML = `<article class="cc-card cc-story" aria-labelledby="ccStoryTitle">
        <figure><img src="${s.art.src}" alt="${esc(s.art.alt)}"></figure>
        <div class="cc-story-page"><p class="pn-label">${esc(s.place)}</p><h2 id="ccStoryTitle" tabindex="-1">${esc(s.title)}</h2>
          <div class="cc-story-text">${resting ? `<p>${esc(camp.rest)}</p>` : Story.paragraphs(s, mine).map((p) => `<p>${esc(p)}</p>`).join("")}</div>
          <div class="cc-story-choices">${resting ? `<button type="button" data-story-leave>Back to the menu</button>`
            : s.choices ? s.choices.map((c, i) => `<button type="button" data-story-pick="${i}"${mine.choices[s.id] === i ? ` class="is-mine"` : ""}>${esc(c)}${mine.choices[s.id] === i ? ` <small>your choice before</small>` : ""}</button>`).join("")
              : `<button type="button" data-story-next>Continue</button>`}</div></div>
        <footer>${asking ? `<span>Start this story over? Your place and choices are cleared.</span><span><button type="button" data-story-restart-yes>Start over</button><button type="button" data-story-restart-no>Keep my place</button></span>`
          : `<button type="button" data-story-back${at || resting ? "" : " disabled"}>← Back</button>${marks()}<span><button type="button" data-story-restart>Restart</button><button type="button" data-story-leave>Leave</button></span>`}</footer></article>`;
      host.scrollTop = 0;   // each scene opens at its art
      const on = (q, f) => host.querySelectorAll(q).forEach((b) => { b.onclick = () => f(b); });
      const go = (pick) => { keep(Story.choose(ctx.account().story, ID, s.id, pick)); if (at === last) resting = true; else at += 1; draw(); ctx.ended?.(); };
      on("[data-story-pick]", (b) => go(Number(b.dataset.storyPick)));
      on("[data-story-next]", () => go(null));
      on("[data-story-back]", () => { if (resting) resting = false; else at -= 1; draw(); });
      on("[data-story-leave]", leave);
      on("[data-story-restart]", () => { asking = true; draw("[data-story-restart-no]"); });
      on("[data-story-restart-no]", () => { asking = false; draw("[data-story-restart]"); });
      on("[data-story-restart-yes]", () => { keep(Story.restart(ctx.account().story, ID)); at = 0; resting = asking = false; draw(); });
      $(focus)?.focus({ preventScroll: true });
    }

    // The menu under this window starts a battle on Enter, so no key goes past an open story. Escape leaves; buttons keep their own keys.
    const keys = (e) => {
      if (!host.querySelector(".cc-story")) return close();
      if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.(".cc-talkbox")) return;   // Arantxa's line (lore/lore-ui.js) keeps its own keys
      e.stopPropagation();
      if (e.key === "Escape") { e.preventDefault(); leave(); }
    };
    document.addEventListener("keydown", keys, true);
    open = { host, back: ctx.back, ended: ctx.ended, stop: () => document.removeEventListener("keydown", keys, true) };
    draw();
  }

  function close() { open?.stop(); open = null; }
  function leave() {
    const was = open; close();
    if (!was || !was.host.querySelector(".cc-story")) return false;
    was.back(); was.ended?.(); return true;
  }

  return { door, mount, leave };
});
