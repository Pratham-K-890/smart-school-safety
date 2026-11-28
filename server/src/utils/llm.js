const config = require('../config/env');
const ApiError = require('./ApiError');

/**
 * Thin client for any OpenAI-compatible chat API (default: Groq). Every AI feature goes through here.
 * Design rules for the whole AI layer:
 *  - the model only writes text or suggests labels; it never produces prices, scores or database values on its own,
 *  - everything it returns is validated before use, and a person confirms anything that matters,
 *  - text written by the public is untrusted data and is wrapped in tags the model is told never to obey.
 */
const isEnabled = () => !!config.llm.apiKey;

function requireAi() {
  if (!isEnabled()) throw new ApiError(503, 'AI features are switched off. Set LLM_API_KEY on the server to turn them on.');
}

/** Cleans untrusted text before it goes into a prompt: no control characters or tags, one line, length-limited. */
const clean = (t, n = 200) =>
  String(t == null ? '' : t)
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, n);

function parseJson(content) {
  // Reasoning models may emit <think>...</think> first; drop it, and any code fences, before looking for the JSON.
  const text = String(content || '').replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/```(?:json)?/gi, '');
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) throw new Error('model did not return JSON');
  return JSON.parse(match[0]);
}

async function post(body, fetchImpl) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.llm.timeoutMs);
  try {
    return await fetchImpl(`${config.llm.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.llm.apiKey}` },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * @param {object} o  { system, user, json, model, maxTokens }. Text only: images are never sent to the AI provider.
 * @returns {Promise<{text: string, model: string}>}  Throws ApiError (503 off, 429 busy, 502 provider problem).
 */
async function chat({ system, user, json = false, model = config.llm.model, maxTokens = 1500 }, { fetchImpl = globalThis.fetch } = {}) {
  requireAi();
  if (!fetchImpl) throw new ApiError(502, 'Could not reach the AI service.');
  const effort = config.llm.reasoningEffort || (/gpt-oss/i.test(model) ? 'low' : '');
  const body = {
    model,
    temperature: 0,
    max_tokens: maxTokens,
    ...(json ? { response_format: { type: 'json_object' } } : {}),
    ...(effort ? { reasoning_effort: effort } : {}),
    messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
  };

  let res;
  try {
    res = await post(body, fetchImpl);
    if (res.status === 400) {
      // Some providers/models reject JSON mode or reasoning_effort; retry once without them (the prompt still demands JSON).
      const { response_format: _a, reasoning_effort: _b, ...plain } = body;
      res = await post(plain, fetchImpl);
    }
  } catch (err) {
    throw new ApiError(502, err && err.name === 'AbortError' ? 'The AI service took too long to answer. Please try again.' : 'Could not reach the AI service.');
  }
  if (res.status === 429) throw new ApiError(429, 'The AI service is busy (rate limit reached). Please try again in a minute.');
  if (res.status === 401 || res.status === 403) throw new ApiError(502, 'The AI service rejected the API key. Check LLM_API_KEY on the server.');
  if (res.status === 400 || res.status === 404) throw new ApiError(502, `The AI service rejected the request. Check that the model "${model}" exists for your key (run npm run check:ai).`);
  if (!res.ok) throw new ApiError(502, `The AI service returned an error (HTTP ${res.status}).`);

  const data = await res.json().catch(() => null);
  const text = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
  if (!text) throw new ApiError(502, 'The AI service returned an empty answer.');
  return { text: String(text).replace(/<think>[\s\S]*?<\/think>/gi, '').trim(), model };
}

/** Like chat(), but parses one JSON object out of the answer. The caller must still validate its shape. */
async function chatJson(opts, ctx) {
  const { text, model } = await chat({ ...opts, json: true }, ctx);
  try {
    return { json: parseJson(text), model };
  } catch (_e) {
    throw new ApiError(502, 'The AI returned an answer in an unexpected format. Please try again.');
  }
}

module.exports = { isEnabled, requireAi, chat, chatJson, clean, parseJson };
