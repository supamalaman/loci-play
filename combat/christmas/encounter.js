"use strict";
// The Christmas Event: the Christmas Villain and his daughter (muse-christmas-villains-daughter-spec CVD1; R-20261220-14).
// The fight is its own battle behind its own button, like the Boss Rush, all year and as often as the player likes. No Random
// Encounter is ever this one. The rules of the fight are engine/christmas.js, the numbers bosses/boss-data.js.
// Pure functions plus one small card; the UI starts the battle from battleOptions().
//   meet(account)          → the account with the meeting written (the battle started)
//   hear(account)          → the account with his arrival lines written as played
//   recruit(account, state, day) → the account with the day she was talked down, written once
//   speaks(account, state) → should his lines play over this battle?
//   speechLines(account, rng) → all three LINES on first play; one random line on replay (R-20261221-40)
//   filmFor(state, when)   → the film for this moment of the real battle, or null: "arrive" before his lines, "fall" when he is down and she still stands, "after" once the player has won her over (R-20261222-18)
//   mount(doc, parent, done, lines) → the card: Continue or Skip, then done() once
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("../bosses/boss-data.js"));
  else root.ConceptCombatChristmas = factory(root.ConceptCombatBossData);
})(typeof self !== "undefined" ? self : this, function (BD) {
  const BOSS = "christmasVillain", DAUGHTER = "christmas_daughter", ARENA = "warfareField", ENCOUNTER = "christmasPair";
  const AT = { player: [2, 4], warden: [1, 3], soldier: [1, 5], boss: [12, 3], daughter: [11, 5] };
  // Mala's approved lines, in this order (R-20261217-44).
  const LINES = [
    "Oh, good — more cheer. Do you know what cheer costs? I kept every receipt for twenty years, and nobody ever paid me back.",
    "Someone has to say no. Someone has to keep the books while the rest of you sing. That someone is me.",
    "I don't hate Christmas. I just stopped pretending it was free.",
  ];
  // Mala's films (R-20261219-42), in every play of the fight, each once a battle (R-20261220-16; playFilm in ui.js).
  const FILMS = {
    arrive: { id: "christmasIntro", src: "combat/cutscenes/christmas-intro.mp4", still: "combat/cutscenes/christmas-intro.webp", title: "The Christmas Villain arrives",
      alt: "At night, outside a tower, the Soldier and the Warden with his blade of ice face the Christmas Villain and his daughter." },
    fall: { id: "christmasFall", src: "combat/cutscenes/christmas-pt2.mp4", still: "combat/cutscenes/christmas-pt2.webp", title: "The Christmas Villain falls",
      alt: "The Christmas Villain is down on one knee on the ice. His daughter stands behind him, one hand raised." },
    after: { id: "christmasEpilogue", src: "combat/cutscenes/christmas-epilogue.mp4", still: "combat/cutscenes/christmas-epilogue.webp", title: "The Christmas Epilogue",
      alt: "Christmas night by the fire. The Warden laughs in his armchair, holding an ice pack, and the Christmas Villain's daughter laughs beside him, with two friends, a little robot and a sleeping cat." },
  };
  // recruitedOn: the day she was talked down, "YYYY-MM-DD". Written once and never moved (R-20261214-31); no bar is seeded.
  const DAY = /^\d{4}-\d{2}-\d{2}$/;
  const record = (account) => {
    const c = account?.christmas, won = c?.recruited === true && DAY.test(c.recruitedOn || "");
    return { met: c?.met === true, heard: c?.heard === true, ...(won ? { recruited: true, recruitedOn: c.recruitedOn } : {}) };
  };
  const meet = (account) => ({ ...account, christmas: { ...record(account), met: true } });
  // After a won battle in which she was talked down. The same result read twice, or a second win, keeps the first day.
  function recruit(account, state, day) {
    if (record(account).recruited || state?.outcome?.winner !== "player" || state?.christmas?.talk?.recruited !== true || !DAY.test(day || "")) return account;
    return { ...account, christmas: { ...record(account), recruited: true, recruitedOn: day } };
  }
  const hear = (account) => ({ ...account, christmas: { ...record(account), heard: true } });

  // Mala's lineup (R-20261219-43): the Warden and the Soldier fight beside any other character; a player who is the Warden has the Soldier alone.
  // She is the woman in Mala's videos: the live Soldier's kit in the special operations officer's art.
  function allies(main) {
    return [...(main && main !== "warden" ? [{ id: "christmas-warden", character: "warden", side: "player", at: AT.warden.slice() }] : []),
      { id: "christmas-soldier", character: "soldier", side: "player", at: AT.soldier.slice(), eventLoadout: {}, sprite: "special-ops-officer", name: "The Soldier" }];
  }
  function battleOptions({ seed = 0, main = "warden" } = {}) {
    const b = BD.bosses[BOSS], friends = allies(main), { lf, daughterLf } = friends.length === 1 ? b.small : b;   // a player with one friend meets a pair with less life
    return { encounter: ENCOUNTER, mode: "classic", seed: seed >>> 0, startingActor: "player", mainCharacter: main, title: "Christmas, with interest", christmas: true, noEnemyDecks: true,
      participants: [{ id: "player", character: "warden", side: "player", at: AT.player.slice() },
        ...friends,
        { id: `boss-${BOSS}`, character: `boss-${BOSS}`, boss: BOSS, side: "enemy", at: AT.boss.slice(), size: { ...b.size }, maxLF: lf, startingLF: lf },
        { id: DAUGHTER, character: DAUGHTER, side: "enemy", at: AT.daughter.slice(), maxLF: daughterLf }] };
  }

  const speaks = (_account, state) => Object.values(state?.actors || {}).some((u) => u.boss === BOSS && !u.defeated && !u.notArrived);
  function speechLines(account, rng = Math.random) {
    if (!record(account).heard) return LINES.slice();
    const r = typeof rng === "function" ? rng() : Math.random();
    const pick = Math.floor(Math.max(0, Math.min(0.999999999, r)) * LINES.length);
    return [LINES[pick]];
  }
  function filmFor(state, when) {
    if (!state?.christmas) return null;
    if (when === "after") return state.outcome?.winner === "player" && state.christmas.talk?.recruited === true ? FILMS.after : null;   // R-20261222-18: the win is already recorded when finish() asks
    if (state.outcome) return null;
    const up = (test) => Object.values(state.actors || {}).some((u) => test(u) && !u.defeated && !u.escaped && !u.notArrived);
    const his = up((u) => u.boss === BOSS), hers = up((u) => u.character === DAUGHTER);
    if (when === "arrive") return his ? FILMS.arrive : null;
    return when === "fall" && state.christmas.villainFellFirst === true && !his && hers ? FILMS.fall : null;
  }
  function mount(doc, parent, done, lines = LINES) {
    if (!doc || !parent) { done(); return null; }
    const shown = Array.isArray(lines) && lines.length ? lines : LINES;
    const box = doc.createElement("div");
    box.className = "cc-card cc-christmas-speech";
    box.setAttribute("role", "dialog"); box.setAttribute("aria-label", BD.bosses[BOSS].name);
    box.innerHTML = '<b data-christmas-name></b><p data-christmas-line aria-live="polite"></p><div class="cc-row"><button type="button" class="cc-primary" data-christmas-next>Continue</button><button type="button" data-christmas-skip>Skip</button></div>';
    box.querySelector("[data-christmas-name]").textContent = BD.bosses[BOSS].name;
    const line = box.querySelector("[data-christmas-line]"), next = box.querySelector("[data-christmas-next]");
    let i = 0, closed = false;
    const close = () => { if (closed) return; closed = true; box.remove(); done(); };
    next.onclick = () => { i += 1; if (i < shown.length) line.textContent = shown[i]; else close(); };
    box.querySelector("[data-christmas-skip]").onclick = close;
    line.textContent = shown[0];
    parent.appendChild(box);
    try { next.focus(); } catch { /* no focus in a bare document */ }
    return { el: box, close, retire() { closed = true; box.remove(); } };
  }
  // Her words in the talk, Mala's approved lines letter for letter (R-20261219-45, -46; claude/drops-2026-12-19/christmas-daughter/LINES.md).
  //   open · lines[id] = { you, her } · beats: her story, three in order · joins: what she says when she decides · closes: the third unkind thing in a row
  //   early: companionship too soon · again: a kind thing said twice · warn: one more unkind thing and she walks (R-20261219-46). A blank would show nothing.
  const WORDS = {
    open: "Don't. He's down, you won. Take your bow and go.",
    lines: {
      love: { you: "You stood in front of him because you love him.", her: "Somebody had to. Don't make it pretty." },
      grief: { you: "You've been missing him for years, and he was standing right there.", her: "That's the rotten part. You can't bring flowers to a man who's still at breakfast." },
      kindness: { you: "You've been kind before, when nobody was counting.", her: "Once. I left a music box on a neighbor's step and ran. No card. Papa looked for the receipt for a week." },
      choose: { you: "What happens next is up to you.", her: "Nobody's ever told me that without a bill attached. ...You're sure there's no bill?" },
      good: { you: "The best of him isn't gone. You have some of it.", her: "I have his laugh, you know. I stopped using it. It made him go quiet." },
      company: { you: "You don't have to do this alone. Come with us.", her: "You just knocked my father down. ...Is it warm, where you're going?" },
      condemn: { you: "Your father was a monster.", her: "You knew him for ten minutes." },
      surrender: { you: "It's over. Give up.", her: "There it is. Everyone's so gentle until they're winning." },
      likeHim: { you: "You're just like him.", her: "Which him? ...No. You wouldn't know there were two." },
      condition: { you: "I'll forgive you, if you make it up to us.", her: "'If.' He has that word on every receipt." },
    },
    early: "So I'd stand in front of you instead. No, thank you. I know that job.",
    again: "You said that already. ...No, go on. I didn't mind it.",
    warn: "Careful. I've walked out on better speeches than this.",
    beats: [
      "He never asked me to take a hit for him. I just kept adding up what I owed. It always came to one more.",
      "He used to build toys. Christmas Eve, he'd wind up every last one and march them down the stairs, and he'd be laughing before I was. There weren't any receipts then.",
      "Everyone else only met the man with the ledger. If I keep his books, that's all anyone will ever know of him.",
    ],
    joins: ["Rest, Papa. I'll wind them up this year.", "I'm coming with you. Not because I owe you. I want to see who I am when nobody's counting.", "Here. It doesn't bite. ...This one doesn't."],
    closes: "That's enough. All my life someone's been telling me what I owe. Next time, try asking me what I want.",
  };
  // What is said after the line just spoken, in order: the player's words, her answer, then a beat, a warning or an ending.
  function reply(talk, words = WORDS) {
    const l = talk?.last; if (!l) return [];
    const w = words.lines[l.line] || {}, her = l.as === "early" ? words.early : l.as === "again" ? words.again : w.her;
    return [w.you && { who: "you", text: w.you }, ...[talk.closed && !talk.recruited ? words.closes : her, l.beat && words.beats[l.beat - 1], l.warn && words.warn, ...(talk.recruited ? words.joins : [])].map((text) => text && { who: "her", text })].filter(Boolean);
  }
  // The Talk panel (CVD2): what may be said to her now. options: engine/christmas.js talkOptions(); note: what the last line did; spoken: reply() lines; say(id) or leave() once.
  // With options null it is her last word: the spoken lines and Continue.
  function mountTalk(doc, parent, options, note, say, leave, spoken = []) {
    if (!doc || !parent || (!options && !spoken.length)) return null;
    const box = doc.createElement("div"), el = (tag, text) => { const n = doc.createElement(tag); if (text) n.textContent = text; return n; };
    box.className = "cc-card cc-christmas-speech cc-christmas-talk";
    box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "Talk Her Down");
    let closed = false; const once = (f) => { if (closed) return; closed = true; box.remove(); f(); };
    const rows = el("div"), foot = el("div"), back = el("button", options ? "Back to the fight" : "Continue"), status = el("p", note || (options ? `Each line costs ${options.cost} AP.` : "")), talk = el("div");
    talk.className = "cc-talk-said"; talk.setAttribute("aria-live", "polite");
    for (const t of spoken) { const p = el("p", t.text); p.dataset.christmasWho = t.who; talk.appendChild(p); }
    status.setAttribute("aria-live", "polite"); status.dataset.christmasNote = ""; rows.className = "cc-talk-lines"; foot.className = "cc-row";
    for (const l of options?.lines || []) {
      const words = WORDS.lines[l.id]?.you || l.label, b = el("button", l.said ? `${words} · said` : words); b.type = "button"; b.dataset.christmasSay = l.id; b.disabled = l.off; b.onclick = () => once(() => say(l.id)); rows.appendChild(b);
    }
    back.type = "button"; back.dataset.christmasLeave = ""; back.onclick = () => once(leave); foot.appendChild(back);
    box.append(el("b", options ? `Talk to ${options.name}` : BD.names?.[DAUGHTER] || "The Christmas Villain's Daughter"), ...(spoken.length ? [talk] : []), ...(status.textContent ? [status] : []), ...(options ? [rows] : []), foot);
    box.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); once(leave); } });
    parent.appendChild(box);
    try { (rows.querySelector("button:not([disabled])") || back).focus(); } catch { /* no focus in a bare document */ }
    return { el: box, retire() { closed = true; box.remove(); } };
  }
  return { BOSS, DAUGHTER, ARENA, ENCOUNTER, AT, LINES, record, meet, hear, recruit, battleOptions, speaks, speechLines, FILMS, filmFor, mount, mountTalk, WORDS, reply };
});
