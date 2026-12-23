# Gangway Check

Indian seafarers lose money to people who pretend to be crewing agents. Gangway Check is a
website where a seafarer pastes a job message, or types an agency's name, and sees two
things before paying or sending papers: whether the agency is on the government's licence
list, and which warning signs the message has.

**Live site:** https://houscadeapp.github.io/gangway-check/

It is also an open agentic website. Its assistant can run the same checks in a chat, and an
assistant on any other site, such as a job board, can call them too.

## How it decides

Fixed rules decide, not a model. The same message always gets the same answer, and each
warning sign quotes the words it comes from. The assistant reports that answer and is told
never to change it.

- **Licence:** the message's licence number or agency name is compared with a copy of the
  official list of recruitment licences (RPSL): 1,004 licences, copied on 22 December 2026.
- **Message:** requests for money, UPI addresses, offers to arrange certificates, original
  papers, pressure to decide fast, and an email address that is not the agency's own.
- **Result:** stop, be careful, or no warning signs found. It never says an offer is safe,
  because people copy the names of real agencies.

## What it does not do

- The licence list is a copy. The page shows its date and links to the live list.
- The rules cover English and some Hinglish. A cleverly worded message can pass them.
- It cannot apply for a job, contact an agency or send a complaint. It writes a complaint
  for the visitor to send.

## Privacy

The checks run in the browser and send nothing. The assistant is separate: it sends the
visitor's messages, and the results it reads, to the AI provider whose key the visitor
adds. The key stays in that browser.

The copy of the licence list holds no phone numbers, street addresses or full email
addresses.

## Run it

You need Node 22 or later and a copy of the
[agentic-web repository](https://github.com/cognizant-ai-labs/agentic-web).

```bash
export AGENTIC_WEB=/path/to/agentic-web
npm test
npm run serve
```

Then open http://127.0.0.1:8091/. After a change to `gangway_check.hocon`, run
`npm run build:network`.

To update the licence list, save the page of the
[official list](https://dgma.gov.in/crew-division/list-of-valid-invalid-temporarily-suspended-rpsl)
and run `node tools/build-register.mjs <saved page> <date as YYYY-MM-DD>`.

## Call it from another agent site

Use `https://houscadeapp.github.io/gangway-check/gangway_check` as the partner network. These lookups are
shared with every site and change nothing:

| Lookup | What it gives |
| --- | --- |
| `find_agent` | An agency's licence, place and standing, by name or number |
| `check_message` | The verdict on a job message, with each sign and its reason |
| `get_facts` | Who may recruit, what a seafarer can be charged, and the government helpline |

## Files

| Path | What it is |
| --- | --- |
| `index.html`, `styles.css`, `js/app.js` | The page |
| `js/register.js`, `js/register-data.js`, `js/licence.js` | The licence lookup and its data |
| `js/offer-check.js` | The rules for a job message, and the complaint |
| `gangway_check.hocon` | The assistant: a front agent and a complaint writer |
| `site-actions.js`, `bridge/` | What the assistant, and other sites, can call |
| `agent-manifest.json`, `gangway_check.network.json`, `links.json`, `agent-mcp.json`, `.well-known/` | The public files other sites read |
| `runtime/` | The open agentic web runtime, copied unchanged |
| `tests/` | The tests |

## Sources and licence

Licences, helpline and recruitment rules: Directorate General of Maritime Administration,
Government of India. Fees: Maritime Labour Convention 2006, Standard A1.4. Gangway Check is
not run by the government.

The code is under the MIT licence. `runtime/` is under the Apache License 2.0.
