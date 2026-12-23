// Runs experiments off the page's thread and reports as it goes.
import { trial, remedies, spread, RATES } from './experiment.js';
import { setPath } from './config.js';

let job = 0;
const pause = () => new Promise((r) => setTimeout(r));

self.onmessage = async ({ data }) => {
  const mine = ++job;
  const { what, port, rule, seeds } = data;
  const send = (m) => self.postMessage({ what, id: data.id, ...m });
  const seed = (i) => `trial-${i}`;
  if (what === 'remedies') {
    const base = [];
    const list = remedies(port, rule);
    const runs = list.map(() => []);
    for (let i = 0; i < seeds; i++) {
      base.push(trial(port, rule, seed(i)).wait);
      for (let k = 0; k < list.length; k++) {
        runs[k].push(trial(list[k].port, list[k].rule ?? rule, seed(i)).wait);
        await pause();
        if (mine !== job) return;
      }
      if (i > 0) send({ done: (i + 1) / seeds, base: spread(base), rows: list.map((r, k) => ({ key: r.key, port: r.port, rule: r.rule, ...spread(runs[k].map((x, j) => x - base[j])) })) });
    }
  } else if (what === 'rules') {
    const rules = ['fcfs', 'short', 'cost', 'look'];
    const runs = rules.map(() => []);
    for (let i = 0; i < seeds; i++) {
      for (let k = 0; k < rules.length; k++) { runs[k].push(trial(port, rules[k], seed(i))); await pause(); if (mine !== job) return; }
      if (i > 0) send({ done: (i + 1) / seeds, rows: rules.map((key, k) => ({ key, wait: spread(runs[k].map((r) => r.wait)), cost: spread(runs[k].map((r) => r.cost)), worst: spread(runs[k].map((r) => r.worst)) })) });
    }
  } else if (what === 'curve') {
    const runs = RATES.map(() => []);
    for (let i = 0; i < seeds; i++) {
      for (let k = 0; k < RATES.length; k++) { runs[k].push(trial(setPath(port, 'perWeek', RATES[k]), rule, seed(i))); await pause(); if (mine !== job) return; }
      if (i > 0) send({ done: (i + 1) / seeds, rows: RATES.map((rate, k) => ({ rate, wait: spread(runs[k].map((r) => r.wait)), occupancy: spread(runs[k].map((r) => r.occupancy)).mean })) });
    }
  }
};
