/**
 * Curated list of OpenRouter models for the Settings dropdown.
 * Users can also paste any `provider/model-id` via the "自定义" option.
 */

export interface ModelOption {
  id: string;
  label: string;
}

export interface ModelGroup {
  provider: string;
  models: ModelOption[];
}

export const POPULAR_MODELS: ModelGroup[] = [
  {
    provider: "Anthropic",
    models: [
      { id: "anthropic/claude-opus-4.7", label: "Claude Opus 4.7（旗舰）" },
      { id: "anthropic/claude-sonnet-4.6", label: "Claude Sonnet 4.6" },
      { id: "anthropic/claude-sonnet-4.5", label: "Claude Sonnet 4.5（推荐）" },
      { id: "anthropic/claude-haiku-4.5", label: "Claude Haiku 4.5（小而快）" },
    ],
  },
  {
    provider: "OpenAI",
    models: [
      { id: "openai/gpt-5", label: "GPT-5" },
      { id: "openai/gpt-5-mini", label: "GPT-5 mini" },
      { id: "openai/gpt-4o", label: "GPT-4o" },
      { id: "openai/gpt-4o-mini", label: "GPT-4o mini" },
    ],
  },
  {
    provider: "Google",
    models: [
      { id: "google/gemini-2.5-pro", label: "Gemini 2.5 Pro" },
      { id: "google/gemini-2.5-flash", label: "Gemini 2.5 Flash" },
    ],
  },
  {
    provider: "Meta",
    models: [
      { id: "meta-llama/llama-4-405b-instruct", label: "Llama 4 405B" },
      {
        id: "meta-llama/llama-3.1-70b-instruct",
        label: "Llama 3.1 70B",
      },
      {
        id: "meta-llama/llama-3.1-8b-instruct",
        label: "Llama 3.1 8B（最便宜）",
      },
    ],
  },
  {
    provider: "DeepSeek / Qwen",
    models: [
      { id: "deepseek/deepseek-chat", label: "DeepSeek V3" },
      { id: "qwen/qwen-2.5-72b-instruct", label: "Qwen 2.5 72B" },
    ],
  },
];

export const ALL_MODEL_IDS: string[] = POPULAR_MODELS.flatMap((g) =>
  g.models.map((m) => m.id),
);
