// Starts the assistant in its section of the page. The page works the same without it.
const GREETING = "Paste a job message, or give me an agency's name or licence number. I can also help you write a complaint.";

async function start() {
  const status = document.querySelector("#assistant-status");
  const base = new URL("./", import.meta.url).href;
  try {
    const { boot } = await import("./runtime/index.js");
    const { engine } = await boot("#agent-app", {
      originUrl: base,
      sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", base).href,
    });
    const needsKey = !engine.mockLLM && !engine.publisherFundedLLM && (!engine.byokKey || engine.byokKey === "demo");
    status.textContent = needsKey
      ? "The assistant needs your AI provider key. Add it in AI model settings below. The checks above work without one."
      : "The assistant is ready.";
    const first = document.querySelector("#ns-msgs .ns-msg.bot");
    if (!needsKey && first) first.textContent = GREETING;
  } catch (error) {
    status.textContent = "The assistant could not load. You can still use the page.";
    console.error("Assistant startup failed", error);
  }
}

if (typeof window !== "undefined") await start();
