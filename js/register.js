// Answers "is this agency on the official licence list?" from the saved copy.
import { COPY_DATE, ROWS, SOURCE_URL } from "./register-data.js";
import { REGIONS, licenceKey, plainName } from "./licence.js";

const DAY = 86400000;

/** Today's date in India, as YYYY-MM-DD. Tests set `Clock.fixed`. */
export const Clock = {
  fixed: null,
  today() {
    return Clock.fixed ?? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  },
};

/** "2026-12-22" → "22 December 2026". */
export function longDate(iso) {
  if (!iso) return "not given";
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
}

const STANDING = {
  valid: (r) => `On the official list as valid, until ${longDate(r.validTo)}.`,
  ended: (r) => `Listed as valid, but its licence period ended on ${longDate(r.validTo)}. It may have been renewed, so check the live list.`,
  blocked: () => "Blocked: the official list shows this licence as temporarily suspended.",
  invalid: () => "Invalid: the official list shows this licence as no longer valid.",
};

const AGENTS = ROWS.map(([key, licence, agency, place, issued, validTo, status, domains]) => ({
  key, licence, agency, place, issued, validTo, status, domains, plain: plainName(agency),
}));
const BY_KEY = new Map(AGENTS.map((a) => [a.key, a]));

// Words such as "marine" are in hundreds of names, so they say little about which agency
// is meant. Each word counts for more the fewer names it is in.
const SEEN = new Map();
for (const a of AGENTS) for (const w of new Set(a.plain.split(" "))) SEEN.set(w, (SEEN.get(w) ?? 0) + 1);
const weight = (word) => Math.log(1 + AGENTS.length / (SEEN.get(word) ?? 1));

/** How alike two words are, from 0 to 1, by the edits needed to turn one into the other. */
function alike(a, b) {
  if (a === b) return 1;
  if (a.length >= 4 && b.startsWith(a)) return 0.95;
  if (Math.abs(a.length - b.length) > 2 || Math.min(a.length, b.length) < 4) return 0;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    row = next;
  }
  const score = 1 - row[b.length] / Math.max(a.length, b.length);
  return score >= 0.75 ? score * 0.95 : 0;
}

/** Where one agency stands today: "valid", "ended", "blocked" or "invalid". */
export function standingOf(agent, today = Clock.today()) {
  return agent.status === "valid" && agent.validTo && agent.validTo < today ? "ended" : agent.status;
}

/** One agency as plain data, for the page and the assistant. */
export function describe(agent, today = Clock.today()) {
  const standing = standingOf(agent, today);
  return {
    licence: agent.licence,
    agency: agent.agency,
    place: agent.place || "not given",
    standing,
    meaning: STANDING[standing](agent),
    validUntil: agent.validTo,
    companyEmailDomains: agent.domains,
  };
}

export const agentByKey = (key) => BY_KEY.get(key) ?? null;

/** Facts about the copy of the list this site holds. */
export function copyFacts(today = Clock.today()) {
  const daysOld = Math.max(0, Math.round((Date.parse(today) - Date.parse(COPY_DATE)) / DAY));
  const count = (s) => AGENTS.filter((a) => standingOf(a, today) === s).length;
  return {
    copyDate: COPY_DATE,
    copyDateText: longDate(COPY_DATE),
    daysOld,
    old: daysOld > 45,
    officialList: SOURCE_URL,
    total: AGENTS.length,
    valid: count("valid"),
    ended: count("ended"),
    blocked: count("blocked"),
    invalid: count("invalid"),
  };
}

/**
 * Look up an agency by licence number or name. Small spelling mistakes are allowed, and
 * a close match is never reported as an exact one.
 *
 * :param query: What the visitor typed.
 * :param limit: The most results to return.
 * :return: {ok, by, exact, matches, more, copyDate, officialList}, or {ok: false, reason}.
 */
export function findAgents(query, limit = 5, today = Clock.today()) {
  const text = String(query ?? "").trim().slice(0, 120);
  const base = { copyDate: COPY_DATE, officialList: SOURCE_URL };
  if (!text) return { ok: false, reason: "Type an agency name or a licence number." };

  const key = /\d/.test(text) ? licenceKey(text) : null;
  if (key) {
    const hit = BY_KEY.get(key);
    return { ok: true, by: "licence", exact: Boolean(hit), matches: hit ? [describe(hit, today)] : [], more: 0, ...base };
  }
  if (/^\d{1,7}$/.test(text)) {
    const hits = REGIONS.map((r) => BY_KEY.get(`${r}-${Number(text)}`)).filter(Boolean);
    return { ok: true, by: "number", exact: hits.length === 1, matches: hits.slice(0, limit).map((h) => describe(h, today)), more: Math.max(0, hits.length - limit), ...base };
  }

  const wanted = plainName(text);
  const words = wanted.split(" ").filter((w) => w.length > 1 && w !== "AND");
  if (wanted.replace(/[^A-Z]/g, "").length < 3 || !words.length) {
    return { ok: false, reason: "Type at least 3 letters of the agency's name, or its licence number." };
  }
  const total = words.reduce((sum, w) => sum + weight(w), 0);
  const scored = [];
  for (const a of AGENTS) {
    if (a.plain === wanted) {
      scored.push({ a, score: 2 });
      continue;
    }
    const names = a.plain.split(" ");
    const sum = words.reduce((s, w) => s + weight(w) * Math.max(...names.map((n) => alike(w, n))), 0);
    const score = sum / total;
    if (score >= 0.72) scored.push({ a, score: score - names.length * 0.002 });
  }
  scored.sort((x, y) => y.score - x.score || x.a.agency.localeCompare(y.a.agency));
  const exact = scored.length > 0 && scored[0].score === 2;
  const kept = exact ? scored.filter((s) => s.score === 2) : scored;
  return {
    ok: true,
    by: "name",
    exact,
    matches: kept.slice(0, limit).map((s) => describe(s.a, today)),
    more: Math.max(0, kept.length - limit),
    ...base,
  };
}

/** Agencies whose full name, without "Pvt Ltd" words, appears in a message. */
export function agentsNamedIn(text) {
  const plain = ` ${plainName(text)} `;
  const hits = AGENTS.filter((a) => {
    const words = a.plain.split(" ");
    // One short or common word, such as "OCEAN", is not enough to say an agency is named.
    if (words.length === 1 && (a.plain.length < 6 || SEEN.get(a.plain) > 1)) return false;
    return plain.includes(` ${a.plain} `);
  });
  return hits.filter((h) => !hits.some((o) => o !== h && o.plain.length > h.plain.length && o.plain.includes(h.plain)));
}

/** Valid agencies whose name holds this agency's name, or is held by it. */
export function validTwins(agent, today = Clock.today()) {
  const holds = (long, short) => ` ${long} `.includes(` ${short} `);
  return AGENTS.filter((a) => a !== agent && standingOf(a, today) === "valid"
    && (holds(a.plain, agent.plain) || (a.plain.includes(" ") && holds(agent.plain, a.plain))));
}
