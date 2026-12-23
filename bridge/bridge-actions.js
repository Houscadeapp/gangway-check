// The lookups this site shares with every other agent site, such as a job board that wants
// to check an agency before a seafarer applies. They return only what the public page
// shows, change nothing, and run on this site's own origin in a hidden frame.
import { SHAPES } from "../js/action-shapes.js";
import { findAgents } from "../js/register.js";
import { checkOffer, seafarerFacts } from "../js/offer-check.js";

const SHARED = { effect: "read", availability: "bridge", callerOrigins: ["*"] };

export function registerActions(actions) {
  actions.register({ ...SHAPES.find_agent, ...SHARED, execute: ({ query }) => findAgents(query) });
  actions.register({ ...SHAPES.check_message, ...SHARED, execute: ({ message }) => checkOffer(message) });
  actions.register({ ...SHAPES.get_facts, ...SHARED, execute: () => seafarerFacts() });
}
