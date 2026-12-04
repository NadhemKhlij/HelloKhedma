// Salary expectations in the mock interview (ROADMAP mock interview #3, 2026-12-04): the HR screening ends with "What are
// your salary expectations?" (content/interview/common.json "b-salary"), and the report reads the figure the candidate
// gave and places it on the path's market range (pulse.js marketPay: Adzuna's advertised salaries, or the offers seen
// on the Offers page). No DOM, nothing sent anywhere; the report (js/mock.js) draws the result.
//   askedPay(text, currency) -> { min, max, currency, period, yearMin, yearMax, stated } | null
//     the figure in an answer, typed or transcribed ("48 to 54k euros", "between 48 and 54 thousand", "45 000 € brut
//     par an", "3 500 € par mois"); spoken thousands ("thousand", "mille") become "k". `currency` is used when the
//     answer names none (stated: false).
//   judgePay(ask, market) -> { key, level, wide, single }
//     key: none (no figure) | below (top of the ask under the market's middle half) | above (bottom of the ask over it)
//     | in (overlaps it) | currency (different currencies) | nomarket (no reference); level "ok" | "warn";
//     wide: the range spans more than 25 % (the employer hears its bottom); single: one figure, no range.
import { parseSalary } from "./salary.js";

const SPOKEN_K = /(\d+(?:[.,]\d+)?)\s*(?:thousands?|mille|k)\b/gi;
const NAMED = /€|\beur(?:os?)?\b|\$|\busd\b|dollars?|£|\bgbp\b|pounds?|livres?|\bchf\b|francs?|\btnd\b|\bdt\b|dinars?/i;

export function askedPay(text, currency = "EUR") {
  if (!text) return null;
  let s = String(text).replace(SPOKEN_K, "$1k");
  // "between 48 and 54k" / "entre 48 et 54k": the k of the second figure applies to the first (salary.js does it);
  // "entre 48 et 54 000 €": the first figure is in thousands too.
  s = s.replace(/\b(\d{2,3})\s+(and|et|to|à|-|–)\s+(\d{2,3})[  .,]000\b/gi, "$1k $2 $3k");
  // The question is about pay, so a lone "40k" counts: each sentence is read again as if it began with "salary".
  const p = parseSalary(s, { trusted: true }) || s.split(/[.;!?\n]/).map((x) => parseSalary(`salary ${x}`, { trusted: true })).find(Boolean);
  if (!p) return null;
  const stated = NAMED.test(s);
  return { ...p, currency: stated ? p.currency : currency, stated };
}

export function judgePay(ask, market) {
  if (!ask) return { key: "none", level: "warn", wide: false, single: false };
  const wide = ask.yearMax > ask.yearMin * 1.25, single = ask.yearMax === ask.yearMin;
  const base = { wide, single };
  if (!market) return { key: "nomarket", level: wide ? "warn" : "ok", ...base };
  if (market.currency && ask.currency !== market.currency) return { key: "currency", level: "ok", ...base };
  if (ask.yearMax < market.low) return { key: "below", level: "warn", ...base };
  if (ask.yearMin > market.high) return { key: "above", level: "warn", ...base };
  return { key: "in", level: wide ? "warn" : "ok", ...base };
}
