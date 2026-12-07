import { createOpenAI } from '@ai-sdk/openai';
import { modelSettings } from './model';

export function localMastraModel(): ReturnType<ReturnType<typeof createOpenAI>> {
  const settings = modelSettings();
  return createOpenAI({
    baseURL: settings.baseURL,
    apiKey: settings.apiKey,
  })(settings.model);
}
