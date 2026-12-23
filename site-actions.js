// Gives the assistant the page's own operations. Each one calls the method the page's
// buttons call, so the assistant and the page can never disagree.
import { App } from "./js/app.js";
import { SHAPES } from "./js/action-shapes.js";
import { seafarerFacts } from "./js/offer-check.js";

export function registerActions(actions) {
  actions.register({ ...SHAPES.find_agent, effect: "write", execute: ({ query }) => App.page.lookUp(query) });
  actions.register({ ...SHAPES.check_message, effect: "write", execute: ({ message }) => App.page.checkMessage(message) });
  actions.register({ ...SHAPES.get_facts, effect: "read", execute: () => seafarerFacts() });
  actions.register({
    name: "write_complaint",
    description: "Write a complaint in the page's form, for the visitor to copy and send. Call it only when the visitor wants a complaint and has said what happened. Leave out anything they did not say. Returns the text and where to send it. Nothing is sent.",
    effect: "write",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["whatHappened"],
      properties: {
        whatHappened: { type: "string", minLength: 1, maxLength: 2000, description: "What happened, in the visitor's own words." },
        agency: { type: "string", maxLength: 120, description: "The agency or person." },
        licence: { type: "string", maxLength: 40, description: "The licence number they gave." },
        date: { type: "string", maxLength: 40, description: "When it happened." },
        amountPaid: { type: "string", maxLength: 60, description: "Money paid, with the currency." },
        contact: { type: "string", maxLength: 120, description: "How the agent contacted the visitor." },
      },
    },
    execute: (details) => App.page.draftComplaint(details),
  });
}
