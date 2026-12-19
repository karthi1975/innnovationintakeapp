// Clients that touch no network: used where a kind of AI call is not available (embeddings with the OpenAI-compatible profile;
// the hosted site without a key). Each throws `LlmError('not_configured')`, which the app already shows as "AI help is not set up".
import { LlmError } from '@intake/shared/ports/errors';
import type { EmbeddingClient, EmbeddingResponse, LlmClient, LlmResponse } from '@intake/shared/ports/index';

export class DisabledLlmClient implements LlmClient {
  async generate(): Promise<LlmResponse> {
    throw new LlmError('not_configured');
  }
}

export class DisabledEmbeddingClient implements EmbeddingClient {
  async embed(): Promise<EmbeddingResponse> {
    throw new LlmError('not_configured');
  }
}
