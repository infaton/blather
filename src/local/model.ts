export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ModelSettings {
  baseURL: string;
  model: string;
  apiKey: string;
}

export function modelSettings(): ModelSettings {
  return {
    baseURL: (process.env.BLATHER_MODEL_URL || 'http://127.0.0.1:1234/v1').replace(/\/$/, ''),
    model: process.env.BLATHER_MODEL || 'qwen/qwen4-35b-a3b',
    apiKey: process.env.BLATHER_MODEL_KEY || 'local',
  };
}

export async function probeModel(timeoutMs = 4000): Promise<{ ok: boolean; model: string; baseURL: string; detail: string }> {
  const settings = modelSettings();
  try {
    const response = await fetch(`${settings.baseURL}/models`, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: { Authorization: `Bearer ${settings.apiKey}` },
    });
    if (!response.ok) {
      return { ok: false, model: settings.model, baseURL: settings.baseURL, detail: `HTTP ${response.status}` };
    }
    const body = await response.json() as { data?: Array<{ id?: string }> };
    const ids = (body.data ?? []).map((item) => item.id).filter((id): id is string => Boolean(id));
    const listed = ids.includes(settings.model);
    return {
      ok: listed,
      model: settings.model,
      baseURL: settings.baseURL,
      detail: listed ? 'model is listed' : `not listed; first ids: ${ids.slice(0, 4).join(', ') || 'none'}`,
    };
  } catch (error) {
    return {
      ok: false,
      model: settings.model,
      baseURL: settings.baseURL,
      detail: error instanceof Error ? error.message : 'no answer',
    };
  }
}

export async function completeChat(
  messages: ChatMessage[],
  options: { maxTokens?: number; timeoutMs?: number } = {},
): Promise<{ text: string; tokens: number }> {
  const settings = modelSettings();
  const response = await fetch(`${settings.baseURL}/chat/completions`, {
    method: 'POST',
    signal: AbortSignal.timeout(options.timeoutMs ?? 120000),
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${settings.apiKey}`,
    },
    body: JSON.stringify({
      model: settings.model,
      messages,
      max_tokens: options.maxTokens ?? 400,
      temperature: 0.3,
    }),
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Local model refused the request (${response.status}). ${detail.slice(0, 180)}`);
  }
  const body = await response.json() as {
    choices?: Array<{ message?: { content?: string; reasoning_content?: string } }>;
    usage?: { total_tokens?: number };
  };
  const message = body.choices?.[0]?.message;
  const text = (message?.content || message?.reasoning_content || '').trim();
  if (!text) throw new Error('Local model returned an empty answer');
  return { text, tokens: body.usage?.total_tokens ?? text.split(/\s+/).length };
}
