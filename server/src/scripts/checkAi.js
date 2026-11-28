// Checks the AI settings: key accepted, chat model exists, and a tiny JSON answer works.
// Usage: npm run check:ai
const config = require('../config/env');
const { isEnabled, chatJson } = require('../utils/llm');

(async () => {
  if (!isEnabled()) { console.log('AI is OFF: LLM_API_KEY is empty. Nothing to check.'); return; }
  console.log(`Provider: ${config.llm.baseUrl}`);
  try {
    const res = await fetch(`${config.llm.baseUrl}/models`, { headers: { Authorization: `Bearer ${config.llm.apiKey}` } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const ids = ((await res.json()).data || []).map((m) => m.id);
    console.log(`${ids.includes(config.llm.model) ? 'OK     ' : 'MISSING'} Chat model: ${config.llm.model}`);
  } catch (e) { console.log(`Could not list models (${e.message}); continuing with a direct test.`); }
  try {
    const { json } = await chatJson({ system: 'Reply with the JSON {"ok": true} and nothing else.', user: 'ping', maxTokens: 200 });
    console.log(json && json.ok ? 'OK      Chat request works.' : `Unexpected answer: ${JSON.stringify(json)}`);
  } catch (e) { console.log(`FAILED  Chat request: ${e.message}`); process.exitCode = 1; }
})();
