// Checks the licence lookup and the offer rules on ordinary and tricky messages.
import assert from "node:assert/strict";
import test from "node:test";
import { ROWS } from "../js/register-data.js";
import { Clock, copyFacts, findAgents } from "../js/register.js";
import { checkOffer, writeComplaint } from "../js/offer-check.js";
import { licenceKey, licencesIn } from "../js/licence.js";

Clock.fixed = "2026-12-23";
const ids = (message) => checkOffer(message).signs.map((s) => s.id);
const verdict = (message) => checkOffer(message).verdict;
const ARCH = "Arch Shipping Services, RPSL-CHN-006. ";
const SEVEN = "7 Star Ship Management, RPSL-MUM-162077. ";

test("the published list holds no phone numbers or full email addresses", () => {
  const text = JSON.stringify(ROWS);
  assert.equal(text.includes("@"), false);
  assert.doesNotMatch(text.replace(/"\d{4}-\d\d-\d\d"/g, ""), /(?:\+91|\b[6-9]\d{9}\b)/);
  assert.equal(copyFacts().total, ROWS.length);
});

test("licence numbers are read in the ways people write them", () => {
  for (const raw of ["RPSL-MUM-162077", "RPSL/MUM/162077", "rpsl mum 162077", "RPSL_MUM_162077", "MUM-RPSL-162077"]) assert.equal(licenceKey(raw), "MUM-162077", raw);
  assert.deepEqual(licencesIn("RPSL No. RPSL-MUM-162077, valid").map((l) => l.key), ["MUM-162077"]);
  assert.deepEqual(licencesIn("Office in MUM 400042, call now"), []);
});

test("a lookup finds names with spelling mistakes and never calls them exact", () => {
  const found = findAgents("appollo crew managment");
  assert.equal(found.matches[0].licence, "RPSL-CHN-003");
  assert.equal(found.exact, false);
  assert.equal(findAgents("Arch Shipping Services Pvt Ltd").exact, true);
  assert.equal(findAgents("Blue Dolphin Fake Marine").matches.length, 0);
  assert.equal(findAgents("xy").ok, false);
});

test("a licence stops being valid the day after its last day", () => {
  assert.equal(findAgents("RPSL-CHN-003", 5, "2026-12-23").matches[0].standing, "valid");
  assert.equal(findAgents("RPSL-CHN-003", 5, "2026-12-24").matches[0].standing, "ended");
});

test("any request for money is a stop, however it is worded", () => {
  for (const ask of [
    "Processing fee Rs 50,000 only.",
    "No fees now, pay 40,000 after selection.",
    "No charges before interview but service charge 1.5 lakh after joining",
    "Pay USD 500 for visa processing",
    "Refundable security deposit ₹25000",
    "Total cost 3 lakhs, half before joining",
    "Bhai 1.5 lakh jama karo",
    "Deposit 20000 to confirm your seat",
    "Send 15k by GPay",
    "Registration fee: 2,500/-",
    "Agency charges 50k",
  ]) assert.ok(ids(ARCH + ask).includes("asks-money"), ask);
});

test("wages, denials and phone numbers are not read as a request for money", () => {
  for (const line of [
    "Salary USD 4500 per month.",
    "Wages Rs 95,000 per month.",
    "Basic pay 95,000 monthly",
    "We do not charge any fee from seafarers.",
    "No charges. Company pays for visa and air ticket.",
    "Fees: nil",
    "Send your CV to 98200 12345 before 5 January 2027",
    "Joining at Singapore, contract 6 months, send CV on 9820012345",
    "You never pay an agent for a job.",
  ]) assert.equal(ids(ARCH + line).includes("asks-money"), false, line);
});

test("a clean message is never called safe", () => {
  const report = checkOffer(`${ARCH}2/O for an oil tanker, USD 4500 per month. No fee is charged. Please send your CV.`);
  assert.equal(report.verdict, "clear");
  assert.doesNotMatch(`${report.heading} ${report.summary}`, /\bsafe\b|genuine/i);
  assert.match(report.summary, /not proof/);
});

test("the licence decides, whatever the message claims", () => {
  assert.ok(ids("Government approved! RPSL-MUM-9999999. Send CV.").includes("licence-not-found"));
  assert.ok(ids("4 Matic Shipping Solutions, RPSL-MUM-162215, hiring cooks").includes("licence-invalid"));
  assert.ok(ids("Golden Sea Crewing, RPSL-MUM-162077, needs cadets").includes("other-name"));
  assert.equal(verdict("Vacancy for AB and OS on bulk carrier, send CV today"), "care");
});

test("a licensed company is not called invalid because of an old company with a like name", () => {
  const report = checkOffer("Fleet Management Limited is hiring 2/O for tankers. Send CV.");
  assert.ok(report.signs.some((s) => s.id === "same-name"));
  assert.equal(report.signs.some((s) => s.level === "stop"), false);
});

test("a copied name is caught by the email address", () => {
  assert.ok(ids(`${SEVEN}Email example.only@gmail.com`).includes("other-email"));
  assert.equal(ids(`${SEVEN}Email test@7starship.in`).includes("other-email"), false);
});

test("payment addresses and other hooks are caught, with the words quoted", () => {
  const report = checkOffer("Direct joining, no interview. Pay to seajobs@okaxis. Send original CDC and passport. 2 seats left.");
  const found = Object.fromEntries(report.signs.map((s) => [s.id, s.quote]));
  assert.equal(found["personal-payment"], "seajobs@okaxis");
  for (const id of ["no-interview", "original-papers", "rush"]) assert.ok(found[id], id);
  assert.ok(ids("CDC bhi bana denge bina course ke").includes("papers-made"));
  assert.equal(ids(`${ARCH}Urgent requirement for AB. Send copies of CDC and passport.`).length, 0);
});

test("a seafarer's own costs are explained, not called a scam", () => {
  const report = checkOffer(`${SEVEN}Medical fee Rs 3500 to be paid at the approved doctor.`);
  assert.equal(report.verdict, "care");
  assert.deepEqual(report.signs.map((s) => s.id), ["own-costs"]);
});

test("empty and very long messages are refused with a reason", () => {
  assert.equal(checkOffer("hi").ok, false);
  assert.equal(checkOffer("a ".repeat(5000)).ok, false);
});

test("a complaint holds what the visitor said and is never marked as sent", () => {
  const draft = writeComplaint({ whatHappened: "He took 50,000 and stopped answering.", licence: "RPSL-MUM-162100", agency: "Some Agent" });
  assert.match(draft.text, /7STAR SHIPPING SERVICES PRIVATE LIMITED, invalid/);
  assert.match(draft.text, /He took 50,000/);
  // A box left empty must not turn into a statement the visitor never made.
  assert.match(draft.text, /Money paid: \[amount, or none\]/);
  assert.equal(writeComplaint({ whatHappened: "bad" }).ok, false);
});
