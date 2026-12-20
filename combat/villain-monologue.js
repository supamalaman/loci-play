"use strict";
// Super Villain arrival monologue (muse-villain-monologue-spec#V1; R-20261214-11, R-20261216-01).
// First real entry shows one approved origin as skippable cards over the battle. testBattle never plays or writes seen.
// Grammar is embedded so the shipped page works offline with no Orbit path.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatVillainMonologue = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const SEEN_KEY = "cutscene.super-villain.seen";
  const GRAMMAR = {
  "origin": ["#dam#", "#bridge#", "#medicine#", "#heroes#", "#alarm#", "#ledger#"],

  "dam": ["#enter# | #dam_claim# | #dam_choice# | #dam_turn# | #dam_slip# | #close#"],
  "dam_claim": ["There is a river above this city. I own the dam.", "Everyone drinks from one river. I bought the dam that holds it."],
  "dam_choice": ["One dry summer I had to choose which half of the valley kept its water. I chose. Nobody else would even hold the map.", "I closed one gate and saved eleven towns. The twelfth still writes to me."],
  "dam_turn": ["They call that cruelty. I call it being the only one who counted.", "You would have shared it evenly, and lost the whole valley."],
  "dam_slip": ["My own gardens were never short of water, of course. Somebody had to stay clear-headed.", "I felt their thirst deeply. I said so at the time, from the pool."],

  "bridge": ["#enter# | #bridge_claim# | #bridge_choice# | #bridge_turn# | #bridge_slip# | #close#"],
  "bridge_claim": ["I told them the bridge would fall. I told them for nine years.", "I sent the council forty letters about that bridge. They framed one."],
  "bridge_choice": ["So I brought it down myself, at four in the morning, with nobody on it.", "So I chose the hour it fell. Empty road. No wind. Not one name to carve."],
  "bridge_turn": ["The new one is beautiful. They named it after the mayor.", "They hunted me for the bridge. Nobody asks who was not on it."],
  "bridge_slip": ["I own the company that built the new one. That is not the point, and I wish people would stop raising it.", "Nobody should have that kind of power over a city. Except, briefly, me."],

  "medicine": ["#enter# | #medicine_claim# | #medicine_choice# | #medicine_turn# | #medicine_slip# | #close#"],
  "medicine_claim": ["There was enough medicine for a thousand people, and ten thousand were sick.", "Ten thousand sick. A thousand doses. Everybody in the room looked at the floor."],
  "medicine_choice": ["I gave it to the nurses, the drivers and the bakers first. My own brother was none of those.", "I wrote the list. My mother's name was not on it. I checked twice."],
  "medicine_turn": ["The city lived, and the city hates me for it. I can work with that.", "A good man would have wept and drawn lots. Nine thousand more would have died politely."],
  "medicine_slip": ["I took the first dose myself. Who else was going to finish the list?", "No exceptions, I said. I was very firm about that, right after mine."],

  "heroes": ["#enter# | #heroes_claim# | #heroes_choice# | #heroes_turn# | #heroes_slip# | #close#"],
  "heroes_claim": ["Have you noticed that heroes always arrive after?", "A hero catches you when you fall. Ask one who built the ledge."],
  "heroes_choice": ["I frightened this city once, on purpose. It has had fire drills, lifeboats and locked doors ever since.", "I gave them one enemy to agree about. Three wars ended that week."],
  "heroes_turn": ["Every year more people live, and every year they thank the one in the cape.", "Somebody had to be the reason they stand together. I had the coat for it."],
  "heroes_slip": ["I cannot stand people who do good only to be thanked. Nobody has thanked me once. I keep track.", "I despise a show-off. The coat was made in Milan. The lightning was extra."],

  "alarm": ["#enter# | #alarm_claim# | #alarm_choice# | #alarm_turn# | #alarm_slip# | #close#"],
  "alarm_claim": ["I know what is coming. I have seen the numbers, and the numbers do not blink.", "Something is coming that does not bargain. I have done the arithmetic every night for six years."],
  "alarm_choice": ["There was no time to ask permission, so I took what we will need. The ships. The grain. The power.", "I could warn them and be laughed at, or rob them and be ready. I own forty warehouses now."],
  "alarm_turn": ["When it comes, they will curse my name all the way through my door. And I will let them in.", "I hope I am wrong. I have never wanted anything more than to be merely a thief."],
  "alarm_slip": ["I do not steal. Thieves steal. I look after things that other people still think are theirs.", "There will be a fair price at the door. I have not decided how fair."],

  "ledger": ["#enter# | #ledger_claim# | #ledger_choice# | #ledger_turn# | #ledger_slip# | #close#"],
  "ledger_claim": ["I keep a book of everyone I have hurt. It has names, dates and reasons.", "You think I do not count them. I count them every evening, by hand."],
  "ledger_choice": ["There is a second book, for everyone who is alive because of the first. It is much heavier.", "My book has four hundred and six names on the left page. On the right go the people still alive because of them. I ran out of paper."],
  "ledger_turn": ["Show me your books. No? You have never looked, have you?", "The day I have hurt more than I have saved, I will hand you the pen myself."],
  "ledger_slip": ["I do the adding up myself. I would not trust anyone with a motive.", "You are not in the book yet. Do not make me dishonest; I hate dishonest people."],

  "enter": ["Ah. You came. Sit down, if you like. This will not take long.", "Before we begin, let me correct one thing. I am not the villain here.", "Everybody gets this part wrong, so listen closely.", "I hate speeches. People who make speeches love the sound of themselves. Now, listen."],
  "close": ["Somebody has to make the hard choice. You only have to survive it.", "Hate me if it helps. Then get out of my way.", "I would do it again. I am about to.", "I take no pleasure in this. Ignore the smile.", "Now. Tell me which part you would have done differently."]
};

  function presentVillain(actor) {
    return !!(actor && actor.character === "super_villain" && !actor.notArrived && !actor.defeated);
  }
  function villainsIn(state) {
    return Object.values(state?.actors || {}).filter(presentVillain);
  }
  function expandOnce(text, pick) {
    return String(text).replace(/#([A-Za-z_]+)#/g, (_, key) => {
      const alts = GRAMMAR[key];
      if (!alts || !alts.length) return "";
      return expandOnce(pick(alts), pick);
    });
  }
  function pickAt(list, n) {
    if (!list || !list.length) return "";
    const i = ((n % list.length) + list.length) % list.length;
    return list[i];
  }
  function rngPick(rng) {
    return (list) => {
      const r = typeof rng === "function" ? rng() : Math.random();
      return pickAt(list, Math.floor(r * list.length));
    };
  }
  function compose(opts = {}) {
    const pick = opts.pick || rngPick(opts.rng);
    const originTag = opts.origin || pick(GRAMMAR.origin);
    const origin = String(originTag).replace(/#/g, "");
    const expanded = expandOnce(originTag, pick);
    const cards = expanded.split("|").map((c) => c.trim()).filter(Boolean);
    return { origin, originTag, cards, text: expanded };
  }
  function expansionsOf(text, stack) {
    const parts = String(text).split("#");
    const arg = [];
    for (let i = 0; i < parts.length; i++) {
      if (i % 2 === 0) arg.push([parts[i]]);
      else {
        const key = parts[i];
        const nested = [];
        for (const alt of GRAMMAR[key] || []) nested.push(...expansionsOf(alt, (stack || []).concat(key)));
        arg.push(nested.length ? nested : [""]);
      }
    }
    const out = [];
    const walk = (i, acc) => {
      if (i === arg.length) { out.push(acc.join("")); return; }
      for (const v of arg[i]) walk(i + 1, acc.concat(v));
    };
    walk(0, []);
    return out;
  }
  function skipForTest(ctx = {}) {
    return !!(ctx.testBattle || ctx.autoplay || ctx.steps);
  }
  function decide(ctx = {}) {
    if (skipForTest(ctx)) return { show: false, reason: "test" };
    if (ctx.failed) return { show: false, reason: "failed" };
    if (ctx.offered) return { show: false, reason: "offered" };
    if (ctx.seen) return { show: false, reason: "seen" };
    if (!presentVillain(ctx.actor)) return { show: false, reason: "absent" };
    return { show: true, reason: "entry" };
  }
  function pageSeenOf(doc) {
    try { return doc?.documentElement?.getAttribute?.("data-cc-villain-seen") === "1"; } catch { return false; }
  }
  function markPageSeen(doc) {
    try { doc?.documentElement?.setAttribute?.("data-cc-villain-seen", "1"); } catch {}
  }
  function readSeen(store, mem, doc) {
    if (mem || pageSeenOf(doc)) return true;
    try { return store?.getItem?.(SEEN_KEY) === "1"; } catch { return false; }
  }
  function writeSeen(store) {
    try { store?.setItem?.(SEEN_KEY, "1"); return true; } catch { return false; }
  }
  // One showing: mount, close or fail exactly once, write seen only on a completed live close.
  // Token mismatch or teardown retires without resume or a seen write (Back, a later fight).
  function openSpeech(opts = {}) {
    const token = opts.token;
    let closed = false;
    const live = () => !opts.destroyed?.() && opts.currentToken?.() === token;
    const finish = (completed, reason) => {
      if (closed) return { released: false, seen: false, reason: "once" };
      if (!live()) return { released: false, seen: false, reason: opts.destroyed?.() ? "destroyed" : "stale" };
      closed = true;
      opts.inertSide?.(false);
      if (completed) {
        writeSeen(opts.store);
        opts.setMem?.(true);
        markPageSeen(opts.doc);
      }
      opts.setHold?.(false);
      opts.resume?.();
      const seen = !!(completed && readSeen(opts.store, opts.getMem?.()));
      return { released: true, seen, reason: reason || "close" };
    };
    const fail = () => {
      if (closed) return { released: false, seen: false, reason: "once" };
      opts.markFailed?.();
      return finish(false, "fail");
    };
    const retire = () => {
      closed = true;
      try { opts.parent?.querySelector?.(".cc-villain-speech")?.remove(); } catch {}
      opts.inertSide?.(false);
      opts.setHold?.(false);
      return { released: false, seen: false, reason: "retire" };
    };
    const start = () => {
      if (closed) return { shown: false, reason: "once" };
      opts.setHold?.(true);
      opts.inertSide?.(true);
      let showing;
      try { showing = compose(opts.composeOpts); } catch { showing = null; }
      if (!opts.parent || !showing?.cards?.length) return Object.assign(fail(), { shown: false, showing });
      let ui;
      try {
        ui = mountOverlay(opts.doc, opts.parent, {
          cards: showing.cards,
          onClose: (completed) => finish(!!completed, "close")
        });
      } catch {
        return Object.assign(fail(), { shown: false, showing });
      }
      if (!ui) return Object.assign(fail(), { shown: false, showing });
      return { shown: true, ui, showing, fail, finish, retire };
    };
    return { start, fail, finish, retire };
  }
  function arrivalFromLog(state, from = 0) {
    const log = state?.log || [];
    for (let i = from; i < log.length; i++) {
      const e = log[i];
      if (!e || e.kind !== "arrival") continue;
      const actor = state.actors?.[e.actor];
      if (presentVillain(actor)) return { actor, index: i, rec: e };
    }
    return null;
  }
  function mountOverlay(doc, parent, opts = {}) {
    const cards = (opts.cards || []).map((c) => String(c).trim()).filter(Boolean);
    if (!doc || !parent || !cards.length) return null;
    const prev = parent.querySelector?.(".cc-villain-speech");
    if (prev) prev.remove();
    const box = doc.createElement("div");
    box.className = "cc-card cc-villain-speech";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", "Super Villain");
    box.innerHTML = '<p data-villain-card></p><div class="cc-row"><button type="button" class="cc-primary" data-villain-next>Continue</button><button type="button" data-villain-skip>Skip</button></div>';
    parent.appendChild(box);
    let i = 0;
    const cardEl = box.querySelector("[data-villain-card]");
    const nextBtn = box.querySelector("[data-villain-next]");
    const skipBtn = box.querySelector("[data-villain-skip]");
    const show = () => { cardEl.textContent = cards[i] || ""; };
    const close = (completed) => {
      box.remove();
      if (typeof opts.onClose === "function") opts.onClose(!!completed);
    };
    const next = () => {
      if (i + 1 >= cards.length) close(true);
      else { i += 1; show(); }
    };
    const skip = () => close(true);
    nextBtn.onclick = next;
    skipBtn.onclick = skip;
    show();
    try { nextBtn.focus(); } catch {}
    return { el: box, next, skip, remove: () => box.remove() };
  }
  return { SEEN_KEY, GRAMMAR, presentVillain, villainsIn, compose, expansionsOf, decide, skipForTest, pageSeenOf, markPageSeen, readSeen, writeSeen, arrivalFromLog, mountOverlay, openSpeech, expandOnce, rngPick };
});
