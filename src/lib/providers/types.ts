// Universal provider contract — OpenAI-compatible chat only.
// Provider list lives in src/config/providers.yaml (no per-provider .ts files).

export interface ProviderMessage {
  role: "system" | "user" | "assistant"
  content: string
}

export interface ProviderChatOpts {
  apiKey: string
  model: string
  messages: ProviderMessage[]
  temperature?: number
  maxTokens?: number
  // JSON mode via response_format — most presets support it, some do not
  // (see `jsonMode` in providers.yaml)
  responseFormat?: { type: "json_object" } | { type: "json_schema"; json_schema: { name: string; schema: unknown } } | { type: "text" }
}

export function openAICompatibleChat(baseUrl: string, apiKey: string, body: Record<string, unknown>): Promise<string> {
  return fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
  }).then(async (r) => {
    if (!r.ok) {
      const t = await r.text()
      throw new Error(`${r.status} ${t.slice(0, 500)}`)
    }
    const j = (await r.json()) as { choices?: { message?: { content?: string } }[] }
    return j.choices?.[0]?.message?.content ?? ""
  })
}
