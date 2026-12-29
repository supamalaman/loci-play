"use strict";
// The Invasion (claude-invasion-event-spec IV1; R-20261220-25, R-20261226-54): the catch at the galaxy's edge, on the Events menu.
// Supernova and young Malaman fight beside the player against Cosmos, on one small asteroid. All three belong to this event
// alone: no roster, draft or random pool offers them (young Malaman's seat: R-20261227-20). It can be played as often as you like.
// Pure functions; the UI starts the battle from battleOptions(). The rules of the fight are engine/invasion.js.
//   battleOptions({ seed, main }) → the options engine.create takes
//   record(account)               → { caught, caughtOn? }: the trial record. Later duels add their own rows beside `cosmos`
//   settle(account, state, day)   → the account with the catch written, once, after a won battle of this event
//   speaks(account, state), hear(account), mount(doc, parent, done, stage) → the three lines before the fight, once to a save
//   filmFor(state, when)          → the film for this moment of the real battle, or null
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("../bosses/boss-data.js"));
  else root.ConceptCombatInvasion = factory(root.ConceptCombatBossData);
})(typeof self !== "undefined" ? self : this, function (BD) {
  const ENCOUNTER = "invasionCatch", ARENA = "asteroidRest", TITLE = "The Invasion", FOE = "cosmos";
  const AT = { player: [2, 4], supernova: [1, 2], malaman: [1, 6], cosmos: [10, 4] };
  const LF = { supernova: 100, malaman: 60 };   // first guesses, for the sims
  // Said once to a save, over the waiting battle, after the film. Gannet AP's drafts (2026-12-27), not Mala's words: Mala may rewrite them.
  const LINES = [
    { who: "malaman", text: "Hey! You fight, right? Somebody just stole a planet. A whole planet! Come on, I can get us there." },
    { who: "supernova", text: "That's Cosmos. People lived on that world. Help me stop him, and they can go home." },
    { who: "malaman", text: "See? Told you it was a good idea." },
  ];
  const heard = (account) => account?.invasion?.heard === true;
  const hear = (account) => ({ ...account, invasion: { ...(account?.invasion || {}), heard: true } });
  const speaks = (account, state) => !!state?.invasion && state.encounter === ENCOUNTER && !state.outcome && !heard(account);
  // stage: ui.js talkStage({ you, malaman, supernova }). done() once, by the last line or by Skip.
  function mount(doc, parent, done, stage = {}) {
    if (!doc || !parent || !stage.open) { done(); return null; }
    return stage.open(doc, parent, { className: "cc-invasion-speech", label: TITLE, lines: LINES, reducedMotion: stage.reducedMotion, blip: stage.blip,
      cast: { you: { ...stage.you, side: "left" }, malaman: { ...stage.malaman, side: "right" }, supernova: { ...stage.supernova, side: "right" } }, leaveText: "Skip", on: { leave: done } });
  }
  // The first two shots of the film's second part (Clapperboard CM; R-20261227-21). Young Malaman is not in them, so nothing contradicts the seat he has here.
  const FILMS = { arrive: { id: "invasionOpening", src: "combat/cutscenes/invasion-opening.mp4", still: "combat/cutscenes/invasion-opening.webp", title: TITLE, alt: "A purple figure with a ring over his head smiles at a planet shrunk to a marble between his fingers." } };
  const DAY = /^\d{4}-\d{2}-\d{2}$/;

  function battleOptions({ seed = 0, main = "warden" } = {}) {
    return { encounter: ENCOUNTER, mode: "classic", seed: seed >>> 0, startingActor: "player", mainCharacter: main, title: TITLE, invasion: true, noEnemyDecks: true, pickups: false,   // nothing left lying about on a bare rock
      participants: [
        { id: "player", character: "warden", side: "player", at: AT.player.slice() },
        { id: "invasion-supernova", character: "supernova", side: "player", at: AT.supernova.slice(), maxLF: LF.supernova },
        { id: "invasion-malaman", character: "malaman_teen", side: "player", at: AT.malaman.slice(), maxLF: LF.malaman },
        { id: `boss-${FOE}`, character: `boss-${FOE}`, boss: FOE, side: "enemy", at: AT.cosmos.slice(), maxLF: BD.bosses[FOE].lf, startingLF: BD.bosses[FOE].lf },
      ] };
  }

  // account.invasion.trial = { [who]: "YYYY-MM-DD" }: the day each was first beaten. Written once and never moved, so a replay pays loot, never a second mark.
  const trial = (account) => Object.fromEntries(Object.entries(account?.invasion?.trial || {}).filter(([, day]) => typeof day === "string" && DAY.test(day)));
  const record = (account) => { const day = trial(account)[FOE]; return day ? { caught: true, caughtOn: day } : { caught: false }; };
  function settle(account, state, day) {
    if (state?.encounter !== ENCOUNTER || !state.invasion || state.outcome?.winner !== "player" || record(account).caught || !DAY.test(day || "")) return account;
    return { ...account, invasion: { ...(account.invasion || {}), trial: { ...trial(account), [FOE]: day } } };
  }

  function filmFor(state, when) {
    if (!state?.invasion || state.encounter !== ENCOUNTER || state.outcome) return null;
    return when === "arrive" ? FILMS.arrive : null;
  }
  return { ENCOUNTER, ARENA, TITLE, FOE, FILMS, LINES, battleOptions, record, settle, filmFor, hear, speaks, mount };
});
