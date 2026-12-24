import { setTimeout as sleep } from 'node:timers/promises';
import { z } from 'zod';
import type { ChatModel } from './chat-model.ts';

const ENDPOINT = 'https://api.z.ai/api/paas/v4/chat/completions';
const REQUEST_TIMEOUT_MS = 60_000;
const MAX_ATTEMPTS = 4;

const completionSchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1),
});

export interface GlmOptions {
  readonly apiKey: string;
  readonly model: string;
  readonly retryDelayMs?: number;
  readonly fetch?: typeof fetch;
}

export class GlmChatModel implements ChatModel {
  readonly #options: GlmOptions;
  readonly #fetch: typeof fetch;

  constructor(options: GlmOptions) {
    this.#options = options;
    this.#fetch = options.fetch ?? fetch;
  }

  async completeJson(instructions: string, content: string): Promise<string> {
    for (let attempt = 1; ; attempt += 1) {
      const response = await this.#request(instructions, content);
      if (response.ok) return completionSchema.parse(await response.json()).choices[0]!.message.content;
      const isTemporary = response.status === 429 || response.status >= 500;
      if (!isTemporary || attempt === MAX_ATTEMPTS) {
        throw new Error(`GLM a répondu HTTP ${response.status} : ${(await response.text()).slice(0, 200)}`);
      }
      await sleep((this.#options.retryDelayMs ?? 2_000) * 2 ** (attempt - 1));
    }
  }

  #request(instructions: string, content: string): Promise<Response> {
    return this.#fetch(ENDPOINT, {
      method: 'POST',
      headers: { authorization: `Bearer ${this.#options.apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        model: this.#options.model,
        temperature: 0,
        thinking: { type: 'disabled' },
        response_format: { type: 'json_object' },
        messages: [{ role: 'system', content: instructions }, { role: 'user', content }],
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  }
}
