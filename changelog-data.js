// Loci changelog data (claude-loci-changelog-spec#CL1). UMD global LociChangelog.
// CL1 ships a hand backfill for 1.3.575–1.3.577; CL2 will prepend at ship time.
(function (root) {
  const entries = [
    {
      version: "1.3.577",
      date: "2026-11-24",
      items: [
        { kind: "new", text: "Drone towers now stand over the objects they guard, on both boards.", shelf: "claude-drone-tower-ta1-build" },
        { kind: "new", text: "Dive the Pond: a drowned shelf under town with breath, a rope, and air bells.", shelf: "claude-sunken-r1-build" },
        { kind: "changed", text: "A humble garment that wakes can wake already worn, and lends free dive breath.", shelf: "claude-jinki-jg2-build" },
      ],
      behindTheScenes: 6,
    },
    {
      version: "1.3.576",
      date: "2026-11-23",
      items: [
        { kind: "new", text: "The Triumvirate Hero shares every blow with nearby allies.", shelf: "claude-hotbuilds-trio-t3a-build" },
        { kind: "changed", text: "The Big Game Hunter's Apex and Charge now meet: Catalogued pays Inspiration, Planted Feet holds a Charge.", shelf: "claude-big-game-hunter-h3c-build" },
        { kind: "fixed", text: "Living tile fields can name a bonus spread mode for future kinds.", shelf: "claude-bryophyte-l1-build" },
      ],
      behindTheScenes: 8,
    },
    {
      version: "1.3.575",
      date: "2026-11-22",
      items: [
        { kind: "new", text: "Every finished battle seals a fight tape you can reopen from the Battle over panel.", shelf: "claude-fight-tapes-ft1-build" },
        { kind: "changed", text: "Bond work continues: allies keep tighter shared state across a fight.", shelf: "claude-bonds-b2a-build" },
      ],
      behindTheScenes: 9,
    },
  ];
  root.LociChangelog = { entries };
})(typeof self !== "undefined" ? self : this);
