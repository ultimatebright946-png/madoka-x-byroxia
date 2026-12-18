import type { Config } from '../core/config.ts';
import { log } from '../core/log.ts';
export type Fetch = typeof fetch;
const SYSTEM = 'You are Madoka, a friendly assistant inside a WhatsApp game bot. Keep replies short (under 120 words), helpful and safe.';
async function call(p: { name: string; key: string; model: string }, q: string, cfg: Config['ai'], f: Fetch): Promise<string> {
  const sig = AbortSignal.timeout(cfg.timeoutMs);
  if (p.name === 'gemini') {
    const r = await f(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(p.model)}:generateContent`, { method: 'POST', signal: sig, headers: { 'content-type': 'application/json', 'x-goog-api-key': p.key }, body: JSON.stringify({ systemInstruction: { parts: [{ text: SYSTEM }] }, contents: [{ role: 'user', parts: [{ text: q }] }], generationConfig: { maxOutputTokens: cfg.maxTokens } }) });
    if (!r.ok) throw new Error('gemini ' + r.status); const j: any = await r.json(); const t = j.candidates?.[0]?.content?.parts?.map((x: any) => x.text).join(''); if (!t) throw new Error('gemini empty'); return t;
  }
  const url = { openrouter: 'https://openrouter.ai/api/v1/chat/completions', openai: 'https://api.openai.com/v1/chat/completions', groq: 'https://api.groq.com/openai/v1/chat/completions' }[p.name]!;
  const r = await f(url, { method: 'POST', signal: sig, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + p.key }, body: JSON.stringify({ model: p.model, max_tokens: cfg.maxTokens, messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: q }] }) });
  if (!r.ok) throw new Error(p.name + ' ' + r.status); const j: any = await r.json(); const t = j.choices?.[0]?.message?.content; if (!t) throw new Error(p.name + ' empty'); return t;
}
/** Fallback chain OpenRouter → OpenAI → Groq → Gemini. Never throws; keys are never logged. */
export function makeAi(cfg: Config, f: Fetch = fetch) {
  const hist = new Map<string, number[]>();
  const active = () => cfg.ai.providers.filter(p => p.key);
  return {
    enabled: () => cfg.ai.enabled && active().length > 0,
    health: () => cfg.ai.providers.map(p => ({ provider: p.name, configured: !!p.key, model: p.model })),
    async ask(q: string, o: { user?: string } = {}): Promise<string> {
      if (!cfg.ai.enabled) return 'AI is disabled by the host.'; q = q.slice(0, 1000);
      const now = Date.now(), k = o.user || 'anon', h = (hist.get(k) || []).filter(t => now - t < 60e3); if (h.length >= 6) return '⏳ Too many AI requests — wait a minute.'; h.push(now); hist.set(k, h);
      const ps = active(); if (!ps.length) return 'AI is not configured on this server (no API keys set).';
      for (const p of ps) { try { return (await call(p, q, cfg.ai, f)).trim().slice(0, 1500); } catch (e: any) { log.warn('ai provider failed', p.name, String(e?.message || e).replace(/key[=:]\S+/gi, '')); } }
      return '🤖 All AI providers are unavailable right now. Try again later.';
    },
  };
}
