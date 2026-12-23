# Roadstead

A port congestion simulator for the browser, in English and Turkish. Ships queue outside a port, and you find out why each one waits and what would help.

**Live:** https://mrhakan.github.io/port-congestion-sim/

![The port on the left, the berth plan on the right: eight ships wait, and a dashed line leads from Port Royal at anchor to her planned berth](docs/port.webp)

## The idea

Terminals plan their berths on a chart with metres of quay along one side and hours along the other. A ship is a rectangle: her length by the time she stays.

Here that chart shares its metres with the quay itself. **The yellow line is now.** On one side is the port from above, with ships at anchor, in the channel and alongside. On the other side the hours run on across the concrete, so a ship lying at 200 m has her block at 200 m. A solid block is a ship alongside. An outlined block is one still to come, and you can drag it.

## What you can do

- **Watch and ask why.** Every waiting ship knows what stops her this moment: no berth, tide, fog or wind, the channel, a pilot, tugs, or a berth planned for later. The hours are added up underneath.
- **Change who goes next.** First come first served, shortest stay, costliest wait, a planner that looks ahead, or you.
- **Change the port.** Quays, cranes, pilots, tugs, channel depth and width, traffic, weather. The same ships call again from day 1, so you see at once what the change did.
- **Find out what would help.** Eleven changes, one at a time, each against the port as it is, with the same ships for ten separate months and a 95% range. There is also the curve every port planner fears: waiting against traffic.
- **Plan a shift by hand.** Five short puzzles, then a comparison with four rules and the best plan found by search.

It works on a phone, where the picture turns so that time runs down the page. After the first visit it works offline. A link from the port sheet carries your port and its ships.

<img src="docs/phone.webp" width="300" alt="The same port on a phone: water above, the quay across the middle, the plan running down">

## The model

| | |
|---|---|
| Ships | Four types. Length, draught, cargo and cost per hour hang together; arrivals run from evenly spaced to bunched |
| Moving in | 2 h 15 min: pilot, an hour in the channel, tugs, lines ashore |
| Channel | One ship wide unless you widen it; 20 minutes between ships going the same way; a tenth of the draught under the keel |
| Tide | Two constituents, so there are springs and neaps; deep ships wait for the water |
| Weather | Moves stop in fog and above 30 knots; cranes slow above 25 and stop above 36 |
| Cranes | *n* cranes on one ship work like *n*^0.9; the next free one goes to the ship with the most work left |
| Quay | Continuous, not numbered berths; a ship takes her length plus a tenth |

Ships, tide and weather come from the seed alone. Two rules or two ports always meet the same ships in the same weather, which is what makes the comparisons fair.

The forecast is always right, and there are no breakdowns, meal breaks, customs or yard. The figures are typical values chosen for teaching. **Do not plan a real berth or passage with it.**

## Running it

No build step and no runtime dependencies:

```bash
python3 -m http.server 8080
```

| Where | What |
|---|---|
| `src/sim/` | The model. Plain data and functions, no page. `engine.js` moves it on five minutes at a time, `planner.js` lays the berth plan, `experiment.js` compares |
| `src/view/` | The harbour (canvas) and the plan (buttons over it), on one shared set of coordinates |
| `src/ui/`, `src/i18n/` | Sheets, ship card, evidence strip; all text in English and Turkish |

## Tests

```bash
npm test
```

Checks the model: no two ships overlap on the quay; cranes, pilots and tugs are never overbooked; the channel is never used both ways; no ship sails with cargo left or moves without the water she needs; every hour of waiting is counted exactly once; every rule meets the same ships.

```bash
npm run test:browser
```

Drives the real page with Playwright: dragging, the trials, a whole shift on a phone in Turkish, and a reload without a connection. `tests/find-best.mjs` searches for the best plan of each shift.

## Licence

[AGPL 3.0](LICENSE). The typefaces, Anybody and Atkinson Hyperlegible Next, are under the SIL Open Font License ([text](assets/fonts/LICENSE.txt)).
