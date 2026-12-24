"use strict";
// Where the head is on each battle picture: folder → pose → its centre (x, y) and width (w) in the picture's own pixels, and its tilt in
// degrees clockwise from upright. A picture that is not here has no head, or has not been measured. Kept by tools/build-mask-anchors.mjs
// from each cut's Heads line; after a change by hand run it with --check.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatAnchors = factory();
})(typeof self !== "undefined" ? self : this, function () {
  return {
    "arantxa": {
      "block": {"x":112,"y":62,"w":56,"tilt":0},
      "cast": {"x":101,"y":64,"w":56,"tilt":0},
      "idle": {"x":100,"y":63,"w":56,"tilt":0},
      "knocked-out": {"x":152,"y":30,"w":50,"tilt":-90},
      "punch": {"x":190,"y":64,"w":56,"tilt":0},
      "walk": {"x":127,"y":66,"w":56,"tilt":0}
    },
    "archivist": {
      "block": {"x":145,"y":145,"w":62,"tilt":0},
      "cast": {"x":150,"y":165,"w":60,"tilt":0},
      "idle": {"x":105,"y":62,"w":62,"tilt":0},
      "knocked-out": {"x":255,"y":75,"w":60,"tilt":10},
      "punch": {"x":106,"y":62,"w":62,"tilt":0},
      "walk": {"x":192,"y":58,"w":60,"tilt":0}
    },
    "cyph": {
      "block": {"x":212,"y":176,"w":115,"tilt":0},
      "cast": {"x":293,"y":110,"w":118,"tilt":0},
      "idle": {"x":160,"y":95,"w":120,"tilt":0},
      "knocked-out": {"x":188,"y":145,"w":105,"tilt":-20},
      "punch": {"x":150,"y":150,"w":108,"tilt":0},
      "walk": {"x":190,"y":92,"w":115,"tilt":0}
    },
    "kaipo": {
      "block": {"x":185,"y":42,"w":62,"tilt":0},
      "cast": {"x":172,"y":38,"w":50,"tilt":-35},
      "cast-def": {"x":155,"y":102,"w":58,"tilt":0},
      "cast-off": {"x":172,"y":38,"w":50,"tilt":-35},
      "dodge": {"x":50,"y":32,"w":55,"tilt":0},
      "idle": {"x":175,"y":32,"w":55,"tilt":0},
      "knockback": {"x":172,"y":55,"w":52,"tilt":10},
      "knocked-out": {"x":182,"y":105,"w":55,"tilt":0},
      "punch": {"x":228,"y":38,"w":45,"tilt":5},
      "sit": {"x":103,"y":34,"w":50,"tilt":0},
      "ultimate": {"x":260,"y":30,"w":42,"tilt":0},
      "walk": {"x":225,"y":30,"w":46,"tilt":0}
    },
    "neo-warden": {
      "block": {"x":126,"y":86,"w":86,"tilt":0},
      "cast": {"x":181,"y":114,"w":87,"tilt":0},
      "cast-def": {"x":190,"y":122,"w":88,"tilt":0},
      "cast-off": {"x":180,"y":82,"w":85,"tilt":0},
      "chudan-guard": {"x":181,"y":77,"w":70,"tilt":0},
      "dodge": {"x":398,"y":80,"w":78,"tilt":0},
      "dodge-cut": {"x":414,"y":97,"w":68,"tilt":0},
      "draw-cut": {"x":315,"y":75,"w":70,"tilt":0},
      "dream-open": {"x":255,"y":147,"w":88,"tilt":0},
      "gedan-guard": {"x":182,"y":75,"w":69,"tilt":0},
      "glacial-finisher": {"x":264,"y":275,"w":59,"tilt":-12},
      "horizontal-cut": {"x":195,"y":75,"w":70,"tilt":0},
      "idle": {"x":111,"y":91,"w":87,"tilt":0},
      "jodan-guard": {"x":190,"y":198,"w":66,"tilt":0},
      "knockback": {"x":85,"y":130,"w":75,"tilt":-5},
      "knocked-out": {"x":135,"y":101,"w":83,"tilt":0},
      "parry-deflect": {"x":158,"y":249,"w":62,"tilt":0},
      "polish": {"x":324,"y":145,"w":91,"tilt":0},
      "punch": {"x":213,"y":83,"w":86,"tilt":0},
      "rising-cut": {"x":163,"y":243,"w":62,"tilt":-20},
      "shoot": {"x":206,"y":74,"w":70,"tilt":0},
      "ultimate": {"x":337,"y":118,"w":85,"tilt":0},
      "vertical-slash": {"x":206,"y":236,"w":58,"tilt":0},
      "walk": {"x":190,"y":93,"w":88,"tilt":0}
    },
    "player": {
      "block": {"x":13,"y":10,"w":11,"tilt":0},
      "cast": {"x":10,"y":10,"w":11,"tilt":0},
      "idle": {"x":10,"y":10,"w":11,"tilt":0},
      "knocked-out": {"x":10,"y":7,"w":11,"tilt":-90},
      "punch": {"x":15,"y":10,"w":12,"tilt":0},
      "walk": {"x":15,"y":10,"w":12,"tilt":0}
    },
    "treasure-hunter": {
      "block": {"x":121,"y":48,"w":55,"tilt":0},
      "cast": {"x":108,"y":43,"w":54,"tilt":0},
      "cast-def": {"x":184,"y":38,"w":52,"tilt":0},
      "cast-off": {"x":108,"y":43,"w":54,"tilt":0},
      "dodge": {"x":61,"y":38,"w":52,"tilt":0},
      "idle": {"x":103,"y":39,"w":52,"tilt":0},
      "knockback": {"x":127,"y":57,"w":50,"tilt":25},
      "punch": {"x":147,"y":47,"w":54,"tilt":0},
      "ultimate": {"x":90,"y":98,"w":50,"tilt":-25},
      "walk": {"x":131,"y":38,"w":50,"tilt":0}
    },
    "warden-capoeira": {
      "armada": {"x":78,"y":58,"w":48,"tilt":0},
      "au": {"x":127,"y":218,"w":44,"tilt":180},
      "au-batido": {"x":95,"y":203,"w":44,"tilt":-150},
      "esquiva": {"x":85,"y":68,"w":43,"tilt":0},
      "ginga": {"x":138,"y":52,"w":48,"tilt":0},
      "martelo": {"x":87,"y":50,"w":46,"tilt":0},
      "meia-lua-de-frente": {"x":73,"y":96,"w":50,"tilt":0},
      "negativa": {"x":96,"y":50,"w":41,"tilt":0},
      "queda-de-rins": {"x":88,"y":74,"w":46,"tilt":-20}
    },
    "warden-krav-maga": {
      "aggressive-entry": {"x":204,"y":61,"w":58,"tilt":0},
      "elbow-strike": {"x":145,"y":60,"w":58,"tilt":0},
      "fighting-stance": {"x":142,"y":60,"w":59,"tilt":0},
      "ground-control": {"x":202,"y":80,"w":54,"tilt":0},
      "knee-strike": {"x":102,"y":57,"w":58,"tilt":0},
      "palm-strike": {"x":176,"y":83,"w":57,"tilt":0},
      "parry-counter": {"x":134,"y":69,"w":57,"tilt":0},
      "restraint-subdue": {"x":144,"y":60,"w":57,"tilt":0},
      "takedown": {"x":112,"y":66,"w":60,"tilt":0}
    },
    "warden-muay-thai": {
      "check-block": {"x":84,"y":60,"w":61,"tilt":0},
      "clinch-knee": {"x":100,"y":60,"w":57,"tilt":0},
      "cross": {"x":137,"y":58,"w":58,"tilt":0},
      "jab": {"x":127,"y":57,"w":58,"tilt":0},
      "lead-elbow": {"x":144,"y":60,"w":59,"tilt":0},
      "low-kick": {"x":88,"y":57,"w":58,"tilt":0},
      "muay-thai-stance": {"x":127,"y":60,"w":58,"tilt":0},
      "rear-elbow": {"x":93,"y":54,"w":56,"tilt":0},
      "roundhouse-kick": {"x":82,"y":63,"w":58,"tilt":0},
      "teep-kick": {"x":90,"y":60,"w":58,"tilt":0}
    },
    "warden-stances": {
      "aikido": {"x":112,"y":46,"w":42,"tilt":0},
      "bjj": {"x":117,"y":46,"w":42,"tilt":0},
      "boxing": {"x":113,"y":49,"w":44,"tilt":0},
      "capoeira": {"x":95,"y":74,"w":41,"tilt":0},
      "filipino-kali": {"x":127,"y":45,"w":41,"tilt":0},
      "jeet-kune-do": {"x":116,"y":44,"w":40,"tilt":0},
      "judo": {"x":128,"y":46,"w":42,"tilt":0},
      "karate": {"x":126,"y":47,"w":43,"tilt":0},
      "krav-maga": {"x":117,"y":45,"w":39,"tilt":0},
      "kung-fu": {"x":142,"y":47,"w":42,"tilt":0},
      "muay-thai": {"x":100,"y":44,"w":42,"tilt":0},
      "shaolin": {"x":137,"y":44,"w":38,"tilt":0},
      "silat": {"x":128,"y":46,"w":40,"tilt":0},
      "taekwondo": {"x":88,"y":48,"w":43,"tilt":0},
      "wrestling": {"x":151,"y":44,"w":42,"tilt":0}
    }
  };
});
