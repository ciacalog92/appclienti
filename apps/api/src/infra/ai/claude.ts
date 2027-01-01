import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { diagnosePrompt, SYSTEM_PROMPT, triagePrompt } from './prompts';
import { AiDiagnosisSchema, AiTriageSchema, type AiDiagnoseInput, type AiDiagnosis, type AiProvider, type AiTriage, type AiTriageInput } from './types';

export interface ClaudeModels {
  /** Classificazione e casi semplici. */
  fast: string;
  /** Casi complessi. */
  deep: string;
}

/**
 * Adapter Claude (API Anthropic), solo lato server. Le risposte sono JSON
 * vincolato allo schema e validato con zod; un rifiuto o un output non valido
 * diventa un errore che il dominio trasforma in passaggio a un tecnico.
 */
export class ClaudeAiProvider implements AiProvider {
  readonly simulated = false;
  private readonly client: Anthropic;

  constructor(apiKey: string, private readonly models: ClaudeModels) {
    this.client = new Anthropic({ apiKey, timeout: 60_000, maxRetries: 2 });
  }

  engineName(deep: boolean): string {
    return deep ? this.models.deep : this.models.fast;
  }

  async triage(input: AiTriageInput): Promise<AiTriage> {
    const res = await this.client.messages.parse({
      model: this.models.fast,
      max_tokens: 1024,
      system: SYSTEM_PROMPT,
      output_config: { format: zodOutputFormat(AiTriageSchema), effort: 'low' },
      messages: [{ role: 'user', content: triagePrompt(input) }],
    });
    if (res.stop_reason === 'refusal' || !res.parsed_output) throw new Error(`Classificazione non riuscita (${res.stop_reason})`);
    return res.parsed_output;
  }

  async diagnose(input: AiDiagnoseInput): Promise<AiDiagnosis> {
    const model = this.engineName(input.deep);
    const messages = [{ role: 'user' as const, content: diagnosePrompt(input) }];
    if (input.deep) {
      // Modello superiore: in caso di rifiuto del filtro di sicurezza l'API riprova da sola su un modello di riserva.
      const res = await this.client.beta.messages.parse({
        model,
        max_tokens: 16000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        system: SYSTEM_PROMPT,
        output_config: { format: betaZodOutputFormat(AiDiagnosisSchema), effort: 'high' },
        messages,
      });
      if (res.stop_reason === 'refusal' || !res.parsed_output) throw new Error(`Diagnosi non riuscita (${res.stop_reason})`);
      return res.parsed_output;
    }
    const res = await this.client.messages.parse({
      model,
      max_tokens: 4096,
      system: SYSTEM_PROMPT,
      output_config: { format: zodOutputFormat(AiDiagnosisSchema), effort: 'medium' },
      messages,
    });
    if (res.stop_reason === 'refusal' || !res.parsed_output) throw new Error(`Diagnosi non riuscita (${res.stop_reason})`);
    return res.parsed_output;
  }
}
