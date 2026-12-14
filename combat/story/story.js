"use strict";
// The story campaigns' rules (claude-malaman-story-spec ST1): pure functions over account.story, no page and no battle.
//
//   account.story.<campaign> = { v: 1, beat, loop: 1, choices: {}, outcomes: {} }
//     beat      the id of the furthest scene reached        choices   scene id -> 0 or 1
//     outcomes  "loop:mission" -> a result word (the missions, ST3, write them; here they are only kept)
//
//   normalize(raw)                    every campaign's save, from anything: a bad part loads as its default, never a throw
//   choose(story, id, sceneId, pick)  a new story with the pick kept and the bookmark moved to the next scene (never back)
//   restart(story, id)                a new story with that one campaign at its start
//   paragraphs(scene, save)           the scene's text, its lead picked by an earlier choice
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./malaman-data.js"));
  else root.ConceptCombatStory = factory(root.ConceptCombatMalamanStory);
})(typeof self !== "undefined" ? self : this, function (Malaman) {
  const CAMPAIGNS = { [Malaman.id]: Malaman };
  const obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
  const indexOf = (camp, sceneId) => camp.scenes.findIndex((s) => s.id === sceneId);

  function normalizeOne(camp, raw) {
    const a = obj(raw), picks = obj(a.choices), choices = {};
    for (const s of camp.scenes) if (s.choices && Object.hasOwn(picks, s.id) && (picks[s.id] === 0 || picks[s.id] === 1)) choices[s.id] = picks[s.id];
    const outcomes = Object.fromEntries(Object.entries(obj(a.outcomes)).filter(([k, v]) => /^\d+:\w+$/.test(k) && typeof v === "string"));
    return { v: 1, beat: indexOf(camp, a.beat) >= 0 ? a.beat : camp.scenes[0].id, loop: Number.isInteger(a.loop) && a.loop > 0 ? a.loop : 1, choices, outcomes };
  }
  const normalize = (raw) => Object.fromEntries(Object.entries(CAMPAIGNS).map(([id, camp]) => [id, normalizeOne(camp, obj(raw)[id])]));

  function choose(story, id, sceneId, pick = null) {
    const camp = CAMPAIGNS[id], all = normalize(story), save = all[id], at = indexOf(camp, sceneId), next = camp.scenes[at + 1];
    const choices = camp.scenes[at].choices && (pick === 0 || pick === 1) ? { ...save.choices, [sceneId]: pick } : save.choices;
    const beat = next && at + 1 > indexOf(camp, save.beat) ? next.id : save.beat;
    return { ...all, [id]: { ...save, beat, choices } };
  }
  const restart = (story, id) => ({ ...normalize(story), [id]: normalizeOne(CAMPAIGNS[id]) });
  const paragraphs = (scene, save) => [...(scene.lead ? [scene.lead.options[save.choices[scene.lead.from] || 0]] : []), ...scene.text];

  return { CAMPAIGNS, normalize, choose, restart, paragraphs };
});
