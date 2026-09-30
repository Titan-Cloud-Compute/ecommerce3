export type ChatModelId = string;
export type LlmProvider = 'anthropic' | 'openai' | 'google' | 'mistral';

export interface ProviderTermsEntry {
  name: string;
  termsUrl: string;
}

export const PROVIDER_TERMS: Record<LlmProvider, ProviderTermsEntry> = {
  anthropic: { name: 'Anthropic', termsUrl: 'https://www.anthropic.com/legal/consumer-terms' },
  openai: { name: 'OpenAI', termsUrl: 'https://openai.com/policies/terms-of-use' },
  google: { name: 'Google AI', termsUrl: 'https://policies.google.com/terms' },
  mistral: { name: 'Mistral AI', termsUrl: 'https://mistral.ai/terms/' },
};

export function providerForModelId(modelId: ChatModelId): LlmProvider | null {
  if (!modelId) return null;
  if (modelId.startsWith('claude')) return 'anthropic';
  if (modelId.startsWith('gpt') || modelId.startsWith('o1') || modelId.startsWith('o3')) return 'openai';
  if (modelId.startsWith('gemini')) return 'google';
  if (modelId.startsWith('mistral') || modelId.startsWith('mixtral')) return 'mistral';
  return null;
}
