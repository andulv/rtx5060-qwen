const assert = require("node:assert/strict");
const {simulate} = require("./expert-cache-sim.cjs");
const events = [
  {
    "event": "start",
    "seq": 1,
    "window": 0,
    "schema": 1,
    "layers": 1,
    "experts_per_layer": 3,
    "top_k": 1,
    "layer_bytes": [
      100
    ],
    "slot_bytes": [
      100
    ],
    "prior_rank": [
      0,
      1,
      2
    ],
    "usage": [],
    "across_layers": false
  },
  {
    "event": "state",
    "seq": 2,
    "window": 0,
    "residency": [
      0,
      -1,
      -1
    ],
    "slots": 1,
    "cache_bytes": 100,
    "stage": 0,
    "reason": "start",
    "protected": []
  },
  {
    "event": "window_begin",
    "seq": 3,
    "window": 1
  },
  {
    "event": "demand",
    "seq": 4,
    "window": 1,
    "layer": 0,
    "rows": 2,
    "k": 1,
    "ids": [
      1,
      1
    ],
    "kind": [
      -1,
      -1
    ]
  },
  {
    "event": "window_end",
    "seq": 5,
    "window": 1,
    "ok": true,
    "complete_routes": true
  },
  {
    "event": "adapt_round",
    "seq": 6,
    "window": 1,
    "engine_round": 1,
    "cap": 1,
    "planned": 1
  },
  {
    "event": "moves",
    "seq": 7,
    "window": 1,
    "phase": "planned",
    "planned_round": 1,
    "moves": [
      [
        1,
        0,
        0,
        100,
        0,
        -1
      ]
    ]
  },
  {
    "event": "moves",
    "seq": 8,
    "window": 1,
    "phase": "evicted",
    "planned_round": 1,
    "moves": [
      [
        1,
        0,
        0,
        100,
        0,
        -1
      ]
    ]
  },
  {
    "event": "moves",
    "seq": 9,
    "window": 1,
    "phase": "ready",
    "planned_round": 1,
    "moves": [
      [
        1,
        0,
        0,
        100,
        0,
        1
      ]
    ]
  },
  {
    "event": "state",
    "seq": 10,
    "window": 1,
    "delta": [
      [
        0,
        -1
      ],
      [
        1,
        0
      ]
    ],
    "slots": 1,
    "cache_bytes": 100,
    "stage": 0,
    "reason": "before_window",
    "protected": []
  },
  {
    "event": "window_begin",
    "seq": 11,
    "window": 2
  },
  {
    "event": "demand",
    "seq": 12,
    "window": 2,
    "layer": 0,
    "rows": 1,
    "k": 1,
    "ids": [
      1
    ],
    "kind": [
      0
    ]
  },
  {
    "event": "window_end",
    "seq": 13,
    "window": 2,
    "ok": true,
    "complete_routes": true
  },
  {
    "event": "end",
    "seq": 14,
    "window": 2,
    "complete_windows": 2,
    "open_window": false
  }
];
const r = simulate(events);
const b = r.policies.find(p=>p.name==="decay-085");
const o = r.policies.find(p=>p.name==="observed");
assert.equal(r.audit.classificationMismatch,0);
assert.equal(b.hits,1);
assert.equal(b.planned,1);
assert.equal(b.ready,1);
assert.equal(o.hits,1);
assert.equal(o.plannedBytes,100);
assert.throws(()=>simulate(events.slice(0,-1)));
assert.throws(()=>simulate(events.map((e,i)=>i===4?{...e,seq:99}:e)));
console.log("Expert cache simulator smoke tests passed.");

// Explicitly allow a complete-window prefix, but never an open window.
const partial=simulate(events.slice(0,-1),{allowPartial:true,references:false});
assert.equal(partial.partial,true);
assert.equal(partial.windows,2);
assert.throws(()=>simulate(events.slice(0,-2),{allowPartial:true}));
const strict=simulate(events,{references:false,policies:[{name:"layer",decay:0,margin:1.5,decayByLayer:[0],marginByLayer:[3],min:2,cap:1}]});
assert.equal(strict.policies.find(p=>p.name==="layer").planned,0);
const low=simulate(events,{references:false,policies:[{name:"layer",decay:0,margin:3,decayByLayer:[0],marginByLayer:[1.5],min:2,cap:1}]});
assert.equal(low.policies.find(p=>p.name==="layer").perLayer[0][5],100);
assert.throws(()=>simulate(events,{policies:[{name:"bad",decayByLayer:[0,1]}]}));
assert.throws(()=>simulate(events,{policies:[{name:"bad",marginByLayer:[-1]}]}));
