import en from './en.js';
import tr from './tr.js';

const all = { en, tr };
export let L = en;
export function pickLanguage(code) {
  L = all[code] ?? en;
  return L;
}
export const firstLanguage = (saved, wanted = []) => (all[saved] ? saved : wanted.map((x) => x.slice(0, 2)).find((x) => all[x]) ?? 'en');
export const languages = Object.keys(all);

export const num = (x, digits = 0) => x.toLocaleString(L.locale, { minimumFractionDigits: digits, maximumFractionDigits: digits });
/** Dollars, shortened to thousands or millions. */
export const money = (d) => (d >= 999500 ? L.million(num(d / 1e6, 1)) : L.money(num(d / 1000, d < 99500 && d > 0 ? 1 : 0)));
const pad = (n) => String(n).padStart(2, '0');
export const clock = (t) => `${pad(Math.floor((((t % 1440) + 1440) % 1440) / 60))}:${pad(Math.floor((((t % 60) + 60) % 60) / 5) * 5)}`;
export const dayOf = (t) => Math.floor(t / 1440) + 1;
/** A time as people say it: the hour, and the day when it is not today. */
export const when = (t, now) => (dayOf(t) === dayOf(now) ? clock(t) : `${L.day(dayOf(t))} ${clock(t)}`);
