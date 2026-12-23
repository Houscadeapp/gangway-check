// The names, descriptions and inputs the page and the bridge share, so an agent on
// another site sees the same lookups as the assistant here.
export const SHAPES = {
  find_agent: {
    name: "find_agent",
    description: "Look up a ship-crew agency by name or licence number (RPSL) on India's official list. Call it for any question about whether an agency is licensed, valid, suspended or real. Returns each match with its licence, full name, place, standing and meaning, whether the match is exact, the date of the copy and the link to the live list. No matches means it is not in this copy.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["query"],
      properties: { query: { type: "string", minLength: 1, maxLength: 120, description: "One agency name or one licence number, such as RPSL-MUM-162077." } },
    },
  },
  check_message: {
    name: "check_message",
    description: "Check a ship job offer for warning signs with this site's fixed rules. Call it when there is a job message to check. Pass the message word for word, never a summary. Returns the verdict (stop, care or clear), each sign with the words quoted, what the list says about the agency, and what to do next.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["message"],
      properties: { message: { type: "string", minLength: 1, maxLength: 6000, description: "The whole job message, word for word." } },
    },
  },
  get_facts: {
    name: "get_facts",
    description: "Read who may recruit seafarers in India, what a seafarer can be asked to pay, the government helpline, the date and size of this copy of the licence list, and the sources. Call it for questions about fees, rights, helplines or this site's data.",
    inputSchema: { type: "object", additionalProperties: false, properties: {} },
  },
};
