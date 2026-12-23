// The page: one box that looks up an agency or checks a whole message, and a complaint
// writer. The assistant calls the same methods, through site-actions.js.
import { copyFacts, findAgents } from "./register.js";
import { checkOffer, seafarerFacts, writeComplaint } from "./offer-check.js";

const SAMPLE = `URGENT!! Direct joining for OS, AB and Fitter on a bulk carrier. No interview.
Salary 900 USD per month, 9 months contract.
No agent fees. Only visa processing charges Rs 45,000, refundable.
Pay to seajobs@okexample to confirm. 2 seats left, today only.
Send original CDC and passport by courier.`;

// Signal flags, as ships use them. L: stop your vessel. U: you are running into danger.
// K: I wish to communicate with you.
const FLAGS = {
  stop: { letter: "L", says: "stop at once", paths: [["#ffd21f", "M0 0h60v60H0z"], ["#0d2430", "M30 0h30v30H30zM0 30h30v30H0z"]] },
  care: { letter: "U", says: "you are heading into danger", paths: [["#fff", "M0 0h60v60H0z"], ["#c8202f", "M0 0h30v30H0zM30 30h30v30H30z"]] },
  clear: { letter: "K", says: "I want to talk to you", paths: [["#ffd21f", "M0 0h30v60H0z"], ["#1257a6", "M30 0h30v60H30z"]] },
};
const STANDING_WORDS = { valid: "Valid", ended: "Period ended", blocked: "Suspended", invalid: "Not valid" };

function el(tag, options = {}, ...children) {
  const node = document.createElement(tag);
  const { text, className, ...rest } = options;
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  for (const [name, value] of Object.entries(rest)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

function flagImage(verdict) {
  const ns = "http://www.w3.org/2000/svg";
  const flag = FLAGS[verdict];
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 60 60");
  svg.setAttribute("class", "flag");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", `Signal flag ${flag.letter}: ${flag.says}`);
  for (const [fill, d] of flag.paths) {
    const path = document.createElementNS(ns, "path");
    path.setAttribute("fill", fill);
    path.setAttribute("d", d);
    svg.append(path);
  }
  return svg;
}

class Page {
  constructor() {
    this.last = null;
    this.complaint = null;
    this.box = document.querySelector("#offer");
    this.result = document.querySelector("#result");
    this.fillFacts();
    this.showEmpty();
    document.querySelector("#check-form").addEventListener("submit", (event) => {
      event.preventDefault();
      this.check(this.box.value);
      this.goToResult();
    });
    document.querySelector("#sample").addEventListener("click", () => { this.check(SAMPLE); this.goToResult(); });
    document.querySelector("#clear").addEventListener("click", () => { this.clear(); this.box.focus(); });
    const form = document.querySelector("#complaint-form");
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      this.draftComplaint(Object.fromEntries(new FormData(form)));
    });
    document.querySelector("#copy-complaint").addEventListener("click", () => this.copyComplaint());
  }

  /** A short line is a name or a number. Anything longer is a message. */
  static isLookup(text) {
    const t = text.trim();
    return !t.includes("\n") && t.length <= 80 && t.split(/\s+/).length <= 7 && !/[@₹!?]|\b(?:fee|pay|salary|send|vacancy|hiring|required?)\b/i.test(t);
  }

  /** Look up a name or check a message, whichever was typed, and show the answer. */
  check(text) {
    const value = String(text ?? "");
    return value.trim() && Page.isLookup(value) ? this.lookUp(value) : this.checkMessage(value);
  }

  /** On a phone the answer is below the buttons, so bring its top into view. */
  goToResult() {
    this.result.focus({ preventScroll: true });
    const { top } = this.result.getBoundingClientRect();
    if (top < 0 || top > window.innerHeight * 0.6) this.result.scrollIntoView({ block: "start" });
  }

  lookUp(query) {
    const answer = findAgents(query);
    this.box.value = query;
    this.last = { kind: "lookup", query, answer };
    this.showLookup(query, answer);
    return answer;
  }

  checkMessage(message) {
    const report = checkOffer(message);
    this.box.value = message;
    this.last = { kind: "message", answer: report };
    this.showReport(report);
    return report;
  }

  clear() {
    this.box.value = "";
    this.last = null;
    this.showEmpty();
    return { ok: true };
  }

  draftComplaint(details) {
    const draft = writeComplaint(details);
    const status = document.querySelector("#complaint-message");
    status.textContent = draft.ok ? "Written. Read it, fill in the [brackets], then send it yourself." : draft.reason;
    if (!draft.ok) return draft;
    this.complaint = draft;
    const form = document.querySelector("#complaint-form");
    for (const [name, value] of Object.entries(details)) {
      const field = form.elements?.namedItem(name);
      if (field) field.value = String(value ?? "");
    }
    document.querySelector("#complaint-text").value = draft.text;
    document.querySelector("#copy-complaint").disabled = false;
    document.querySelector("#complaint-send").textContent = `Send it to ${draft.sendTo.email}, or WhatsApp ${draft.sendTo.whatsapp}. Free phone line in India: ${draft.sendTo.phone}.`;
    return draft;
  }

  async copyComplaint() {
    const box = document.querySelector("#complaint-text");
    const status = document.querySelector("#complaint-message");
    try {
      await navigator.clipboard.writeText(box.value);
      status.textContent = "Copied.";
    } catch {
      box.focus();
      box.select();
      status.textContent = "Your browser blocked copying. The text is selected, so copy it by hand.";
    }
  }

  showEmpty() {
    this.result.className = "result empty";
    this.result.replaceChildren(el("p", { text: "Your answer appears here, with the reason for each point." }));
  }

  showRefusal(reason) {
    this.result.className = "result empty";
    this.result.replaceChildren(el("p", { text: reason }));
  }

  agencyCard(a) {
    return el("article", { className: `agency ${a.standing}` },
      el("p", { className: "stamp", text: STANDING_WORDS[a.standing] }),
      el("h3", { text: a.agency }),
      el("p", { className: "licence", text: a.licence }),
      el("p", { text: a.meaning }),
      el("p", { className: "note", text: a.place }));
  }

  showLookup(query, answer) {
    if (!answer.ok) return this.showRefusal(answer.reason);
    const { copyDateText } = copyFacts();
    this.result.className = "result";
    const parts = [];
    if (!answer.matches.length) {
      parts.push(el("h2", { text: "Not on the list" }),
        el("p", { text: `We found no licence for “${query.trim()}” in our copy of ${copyDateText}. Check the spelling, then check the live official list. Do not pay or send papers until you find it.` }));
    } else {
      parts.push(el("h2", { text: answer.exact ? "On the list" : "Closest names on the list" }));
      if (!answer.exact) parts.push(el("p", { text: "Compare the full name and the licence number with what the agent told you." }));
      parts.push(...answer.matches.map((m) => this.agencyCard(m)));
      if (answer.more) parts.push(el("p", { className: "note", text: `${answer.more} more. Type more of the name.` }));
      if (answer.matches.some((m) => m.standing === "valid")) {
        parts.push(el("p", { text: "A valid licence does not prove that the person writing to you works there. Contact the agency with the details on the official list." }));
      }
    }
    this.result.replaceChildren(...parts);
    return undefined;
  }

  showReport(report) {
    if (!report.ok) return this.showRefusal(report.reason);
    this.result.className = `result ${report.verdict}`;
    const signs = el("ol", { className: "signs" }, ...report.signs.map((s) => {
      const item = el("li", { className: s.level }, el("h3", { text: s.title }));
      if (s.quote) item.append(el("blockquote", { text: s.quote }));
      item.append(el("p", { text: s.why }));
      return item;
    }));
    this.result.replaceChildren(
      el("div", { className: "verdict" }, flagImage(report.verdict), el("div", {}, el("h2", { text: report.heading }), el("p", { text: report.summary }))),
      ...(report.signs.length ? [signs] : []),
      ...report.agencies.map((a) => this.agencyCard(a)),
      el("h3", { text: "What to do now" }),
      el("ul", { className: "steps" }, ...report.nextSteps.map((s) => el("li", { text: s }))),
    );
    return undefined;
  }

  fillFacts() {
    const facts = seafarerFacts();
    const list = facts.list;
    document.querySelector("#copy-note").textContent = `Compared with the government's list as of ${list.copyDateText}: ${list.valid} valid, ${list.blocked} suspended and ${list.invalid + list.ended} no longer valid.${list.old ? " This copy is old, so check the live list too." : ""} The check runs on your device.`;
    document.querySelector("#fact-who").textContent = facts.whoMayRecruit;
    document.querySelector("#fact-pay").textContent = facts.whatYouPay;
    document.querySelector("#fact-help").textContent = `The government's 24-hour helpline. Phone ${facts.help.tollFreeIndia} (free in India), WhatsApp ${facts.help.whatsapp}, or email ${facts.help.email}. ${facts.help.timeLimit}`;
    const sources = document.querySelector("#fact-sources");
    facts.sources.forEach((s, i) => sources.append(...(i ? [", "] : []), el("a", { href: s.url, text: s.fact })));
  }

  /** What the page shows now, for the assistant. The visitor's own message is left out. */
  getState() {
    const answer = this.last?.answer;
    return {
      shown: this.last ? this.last.kind : "nothing",
      lookupQuery: this.last?.kind === "lookup" ? this.last.query : null,
      result: answer ?? null,
      complaintWritten: Boolean(this.complaint),
    };
  }
}

export class App {
  static page = new Page();
}
