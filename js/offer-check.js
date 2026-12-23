// Reads a job offer for a ship and lists its warning signs. Fixed rules decide, not a
// model, so the same message always gets the same answer, and each sign quotes the words
// it comes from.
import { licencesIn, plainName } from "./licence.js";
import { Clock, agentByKey, agentsNamedIn, copyFacts, describe, longDate, standingOf, validTwins } from "./register.js";

const MAX = 6000;
const FREE_MAIL = /^(gmail|googlemail|yahoo|ymail|rocketmail|hotmail|outlook|live|rediffmail|icloud|aol|proton|protonmail|zoho)\./i;
const AMOUNT = /(?:₹|\brs\.?|\binr\b|\brupees?\b|\busd\b|us\$|\$)\s*[\d][\d,.]*|\b\d[\d,.]*\s*(?:k|l|lakhs?|lacs?|thousand|hazaa?r|rupees|rs|usd|dollars?|\/-)(?![a-z])/i;
// A number with no currency beside it, such as "pay 40,000 after selection".
const BARE_AMOUNT = /\b\d{1,3}(?:,\d{2,3})+\b|\b\d{4,7}\b/;
const FEE = /\b(?:fees?|charges?|deposit|advance|token(?: amount| money)?|security money|commission|kharcha|paisa|paise|refundable|total cost|package)\b/i;
const NAMED_FEE = /\b(?:processing|registration|service|joining|documentation|document|agency|consultancy|consultation|placement|visa|ticket|file|training|security|booking|confirmation|selection|interview)\s+(?:fees?|charges?|amount|deposit|money)\b/i;
const PAY = /\b(?:pay|deposit|transfer|remit|send|submit|bhejo|bhej|jama|dena|de do)\b/i;
// Words that can only mean handing over money, unlike "send", which may be about a CV.
const PAY_ONLY = /(?<!\b(?:basic|leave|sick|good|high|best|monthly|take-home)\s)\bpay\b(?!\s*(?:[:=-]|scale|slip|is\b))|\b(?:deposit|transfer|remit|jama)\b/i;
const PAY_ROUTE = /\b(?:g ?pay|google pay|phone ?pe|paytm|upi|account (?:no|number)|a\/c|ifsc|scan(?: the)? qr)\b/i;
const NO_FEE = /\b(?:no|not|never|without|zero|nil|free of|don'?t|do not|does not|doesn'?t|koi)\b.{0,45}\b(?:fees?|charges?|pay|payment|deposit|money|cost|paisa)\b|\b(?:fees?|charges?)\b\s*(?:[:=-]\s*)?(?:nil|zero|none|free)\b/i;
const WAGES = /\b(?:salary|wages?|stipend|allowance|per month|monthly|p\.?m\.?)\b|\/\s*month\b/i;
const OWN_COSTS = /\b(?:medical|cdc|passport)\b/i;
const UPI = /(?:^|[\s:(])([\w.-]{2,}@[a-z]{2,15})\b(?![\w-]*\.[a-z])/i;

/** Split a message into short clauses, keeping the commas inside "50,000". */
function clauses(text) {
  return text.split(/[\n;!?]+|\.(?=\s|$)|,(?!\d)|\b(?:but|however|only then|lekin|par)\b/i).map((c) => c.trim()).filter(Boolean);
}

const quote = (s) => (s.length > 140 ? `${s.slice(0, 137).trim()}…` : s);

/** The first part of a message that asks for money, or null. */
function moneyAsk(parts) {
  let own = null;
  for (const c of parts) {
    if (NO_FEE.test(c)) continue;
    const bare = c.replace(/\b[A-Z]{3}\W{0,4}\d{1,7}\b|\+?\d[\d -]{8,}\d/g, " ");
    const amount = AMOUNT.test(c) || (PAY_ONLY.test(c) && BARE_AMOUNT.test(bare));
    const wages = WAGES.test(c);
    const asks = NAMED_FEE.test(c)
      || (FEE.test(c) && amount && !(wages && !PAY.test(c)))
      || (PAY.test(c) && (amount || FEE.test(c) || PAY_ROUTE.test(c)) && !wages);
    if (!asks) continue;
    if (OWN_COSTS.test(c) && !/\b(?:processing|service|agency|placement|joining|security)\b/i.test(c)) {
      own ??= c;
      continue;
    }
    return { kind: "fee", text: c };
  }
  return own ? { kind: "own", text: own } : null;
}

const SIGNS = [
  {
    id: "papers-made",
    level: "stop",
    pattern: /\b(?:cdc|stcw|coc|cop|sea ?time|sea service|certificates?)\b[^.\n]{0,30}\b(?:arranged?|will be made|without (?:course|exam|training)|bana ?denge|ban jaa?yega|ready ?made)\b|\b(?:arrange|provide|make)\b[^.\n]{0,20}\b(?:sea ?time|sea service|fake)\b/i,
    title: "It offers to arrange certificates or sea time",
    why: "Certificates and sea service that you did not earn are false papers. You would be the one holding them.",
  },
  {
    id: "no-interview",
    level: "care",
    pattern: /\b(?:no|without)\s+(?:any\s+)?(?:interview|exam)\b|\b(?:100 ?%|guaranteed?|pakka)\s+(?:job|joining|placement|selection)\b|\bdirect joining\b/i,
    title: "It promises a job without an interview",
    why: "Ship owners check a seafarer's papers and experience before they join. A sure job is a common hook.",
  },
  {
    id: "original-papers",
    level: "care",
    pattern: /\boriginals?\b[^.\n]{0,40}\b(?:passport|cdc|certificates?|documents?)\b|\b(?:passport|cdc|certificates?|documents?)\b[^.\n]{0,20}\boriginals?\b|\b(?:hand ?over|courier|deposit|surrender)\b[^.\n]{0,30}\b(?:passport|cdc)\b/i,
    title: "It asks for your original papers",
    why: "Show originals in person if an agency needs to see them, and take them back the same day. The shipping directorate warns against giving a passport or CDC to people you do not know.",
  },
  {
    id: "visit-visa",
    level: "care",
    pattern: /\b(?:tourist|visit(?:or'?s?)?|visiting)\s+visa\b/i,
    title: "It mentions a tourist or visit visa",
    why: "Ask the agency in writing which ship you will join, at which port, and on what visa.",
  },
  {
    id: "rush",
    level: "care",
    pattern: /\b(?:today only|only today|aaj hi|jaldi|hurry|last (?:few )?(?:seats?|vacanc(?:y|ies)|chance|date today)|(?:few|limited|\d+) seats? (?:left|only)|within (?:\d+|one|two|few) hours?|before (?:tonight|this evening))\b/i,
    title: "It pushes you to decide fast",
    why: "Pressure stops people checking. A real agency will still be there after you have looked it up.",
  },
];

/** Compare the message's email addresses with the agency's own company domain. */
function mailSign(text, agents) {
  const found = [...text.matchAll(/[\w.+-]+@([a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,})/gi)];
  if (!found.length) return null;
  const known = agents.flatMap((a) => a.domains);
  const odd = found.find((m) => !known.some((d) => m[1].toLowerCase() === d || m[1].toLowerCase().endsWith(`.${d}`)));
  if (!odd) return null;
  if (known.length) {
    return {
      id: "other-email", level: "care", title: "The email address is not the one on the official list",
      why: `The list shows addresses at ${known.slice(0, 3).join(", ")} for this agency. People do copy the names of real agencies, so contact it through the official list, not through this message.`,
      quote: odd[0],
    };
  }
  return FREE_MAIL.test(odd[1]) ? {
    id: "free-email", level: "care", title: "It comes from a free email address",
    why: "Some small agencies do use one, but anybody can open it. Confirm through the contact details on the official list.",
    quote: odd[0],
  } : null;
}

/** What the licence list says about the agency in the message. */
function licenceSigns(text, today) {
  const signs = [];
  const agents = [];
  const numbers = licencesIn(text);
  for (const { key, quote: said } of numbers) {
    const agent = agentByKey(key);
    if (!agent) {
      signs.push({
        id: "licence-not-found", level: "stop", title: "Its licence number is not on the list",
        why: `RPSL-${key} is not in our copy of the official list, from ${longDate(copyFacts(today).copyDate)}. Go no further unless you find it on the live list.`,
        quote: said,
      });
      continue;
    }
    agents.push(agent);
    const own = agent.plain.split(" ").filter((w) => w.length > 2);
    const heard = ` ${plainName(text)} `;
    if (own.length && !own.slice(0, 2).some((w) => heard.includes(` ${w} `))) {
      signs.push({
        id: "other-name", level: "care", title: "The licence belongs to a name the message does not mention",
        why: `${agent.licence} is ${agent.agency}'s licence. Ask why the message does not say so, and check with that agency.`,
        quote: said,
      });
    }
  }
  if (!numbers.length) {
    agents.push(...agentsNamedIn(text).slice(0, 3));
    signs.push({
      id: "no-licence", level: "care", title: "It gives no licence number",
      why: agents.length
        ? "It names an agency on the list, but anyone can use a name. Ask for the RPSL number in writing and compare the two."
        : "In India, an agency needs a licence, called an RPSL, to recruit seafarers. Ask for the number and check it here. The one exception is the owner of an Indian ship hiring for its own ship.",
      quote: null,
    });
  }
  for (const agent of agents) {
    const standing = standingOf(agent, today);
    if (standing === "valid") continue;
    // With a name and no number, another agency with nearly the same name may be meant.
    const twins = numbers.length ? [] : validTwins(agent, today);
    if (twins.length) {
      signs.push({
        id: "same-name", level: "care", title: "More than one agency has this name",
        why: `The list has ${agent.agency} (${agent.licence}, ${standing}) and ${twins[0].agency} (${twins[0].licence}, valid). Ask for the licence number to know which one this is.`,
        quote: null,
      });
      continue;
    }
    signs.push({
      id: `licence-${standing}`, level: "stop",
      title: { blocked: "This agency's licence is suspended", invalid: "This agency's licence is not valid", ended: "This agency's licence period has ended" }[standing],
      why: `${agent.agency} (${agent.licence}). ${describe(agent, today).meaning}`,
      quote: null,
    });
  }
  return { signs, agents };
}

const HEADINGS = {
  stop: "Stop. Do not pay or send papers.",
  care: "Be careful. Check these points first.",
  clear: "No warning signs found.",
};
const SUMMARIES = {
  stop: "This message has at least one serious warning sign.",
  care: "Nothing here proves fraud, but something needs an answer before you go on.",
  clear: "That is not proof that the offer is real. Contact the agency yourself, with the details on the official list.",
};

/**
 * Check a job offer's text.
 *
 * :param message: The offer, as pasted.
 * :return: {ok, verdict, heading, summary, signs, agencies, nextSteps, copyDate,
 *   officialList}, or {ok: false, reason}.
 */
export function checkOffer(message, today = Clock.today()) {
  const text = String(message ?? "").trim();
  if (text.replace(/\s/g, "").length < 15) {
    return { ok: false, reason: "Paste the whole message, or type an agency name to look it up." };
  }
  if (text.length > MAX) {
    return { ok: false, reason: `Paste up to ${MAX.toLocaleString("en-IN")} characters. This has ${text.length.toLocaleString("en-IN")}.` };
  }
  const { signs, agents } = licenceSigns(text, today);
  const ask = moneyAsk(clauses(text));
  if (ask?.kind === "fee") {
    signs.unshift({
      id: "asks-money", level: "stop", title: "It asks you for money",
      why: "Under the Maritime Labour Convention, seafarers do not pay to be recruited or placed. Only your own medical certificate, CDC and passport can be your cost.",
      quote: quote(ask.text),
    });
  } else if (ask) {
    signs.push({
      id: "own-costs", level: "care", title: "It mentions a cost that can be yours",
      why: "Your medical certificate, CDC and passport can be your cost. Pay the doctor or the government office directly, not the agent.",
      quote: quote(ask.text),
    });
  }
  const upi = UPI.exec(text);
  if (upi) {
    signs.push({
      id: "personal-payment", level: "stop", title: "It gives a UPI address for payment",
      why: "A job offer should not need one. Money sent by UPI is hard to get back.",
      quote: upi[1],
    });
  }
  for (const sign of SIGNS) {
    const found = sign.pattern.exec(text);
    if (found) signs.push({ id: sign.id, level: sign.level, title: sign.title, why: sign.why, quote: quote(found[0]) });
  }
  const mail = mailSign(text, agents);
  if (mail) signs.push(mail);

  signs.sort((a, b) => (a.level === b.level ? 0 : a.level === "stop" ? -1 : 1));
  const verdict = signs.some((s) => s.level === "stop") ? "stop" : signs.length ? "care" : "clear";
  const facts = copyFacts(today);
  const nextSteps = verdict === "stop"
    ? ["Do not pay, and do not send your passport or CDC.", "Keep the message, the number it came from and any payment receipt.", "If you have paid or sent papers, report it to the shipping directorate's helpline."]
    : ["Find the agency on the live official list.", "Contact it with the details shown there, not the ones in this message.", "Ask for the ship's name, the owner and your employment agreement in writing before you pay for anything."];
  return {
    ok: true, verdict, heading: HEADINGS[verdict], summary: SUMMARIES[verdict], signs,
    agencies: agents.map((a) => describe(a, today)), nextSteps,
    copyDate: facts.copyDate, officialList: facts.officialList,
  };
}

/** What a seafarer should know, with where each fact comes from. */
export function seafarerFacts(today = Clock.today()) {
  const facts = copyFacts(today);
  return {
    whoMayRecruit: "Only an agency with a valid RPSL may recruit and place seafarers in India. The one exception is the owner of an Indian ship hiring for its own ship.",
    whatYouPay: "Seafarers do not pay to be recruited or placed. Your medical certificate, CDC and passport can be your own cost. The shipowner pays for visas.",
    help: {
      name: "e-Navik 24x7 grievance helpline, Directorate General of Maritime Administration",
      tollFreeIndia: "1800-889-7768", whatsapp: "+91 86558 56830", email: "enavik.24x7@gov.in",
      page: "https://dgma.gov.in/crew-division/e-navik-grievance-redressal-mechanism",
      timeLimit: "A complaint about an agency can be made up to three years after what happened.",
    },
    list: facts,
    sources: [
      { fact: "Who may recruit, and the time limit", url: "https://dgma.gov.in/crew-division/crew-rpsl" },
      { fact: "Helpline details", url: "https://dgma.gov.in/crew-division/e-navik-grievance-redressal-mechanism" },
      { fact: "What seafarers pay: Maritime Labour Convention 2006, Standard A1.4, paragraph 5(b)", url: "https://www.ilo.org/international-labour-standards/maritime-labour-convention-2006-amended" },
      { fact: "Licences", url: facts.officialList },
    ],
  };
}

/**
 * Write a complaint the visitor can copy. It is never sent from here.
 *
 * :param details: whatHappened, and optionally agency, licence, date, amountPaid, contact.
 * :return: {ok, text, sendTo}, or {ok: false, reason}.
 */
export function writeComplaint(details) {
  const get = (name) => String(details?.[name] ?? "").trim();
  if (get("whatHappened").length < 20) {
    return { ok: false, reason: "Say what happened in a sentence or two, such as what the agent promised and what they asked for." };
  }
  const found = get("licence") ? findOne(get("licence")) : null;
  const lines = [
    "Subject: Complaint about recruitment of a seafarer", "",
    "To the e-Navik grievance team,", "",
    "I want to report the recruitment described below.", "",
    `Agency or person: ${get("agency") || "[name]"}`,
    `Licence number they gave: ${get("licence") || "[number, or none]"}`,
  ];
  if (get("licence")) {
    lines.push(`On the official list (copy of ${longDate(copyFacts().copyDate)}): ${found ? `${found.agency}, ${found.standing}` : "not found"}`);
  }
  lines.push(
    `Date: ${get("date") || "[date]"}`,
    `Money paid: ${get("amountPaid") || "[amount, or none]"}`,
    `How they contacted me: ${get("contact") || "[phone number, email or app]"}`, "",
    "What happened:", get("whatHappened"), "",
    "I can send the messages and payment receipts I have.", "",
    "Name: [your name]", "Phone: [your number]", "CDC or INDoS number, if you have one: [number]",
  );
  const help = seafarerFacts().help;
  return { ok: true, text: lines.join("\n"), sendTo: { email: help.email, whatsapp: help.whatsapp, phone: help.tollFreeIndia, page: help.page } };
}

function findOne(licence) {
  const hit = licencesIn(`RPSL ${licence}`)[0];
  const agent = hit ? agentByKey(hit.key) : null;
  return agent ? describe(agent) : null;
}
