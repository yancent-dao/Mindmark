import { isClaudeModel, type ToolDefinition } from "@mindmark/agent-core";
import { create } from "zustand";
import { persist } from "zustand/middleware";

export type ModelTier = "medium" | "small" | "large";

export interface LLMRoute {
  /** Model id to send to OpenRouter (may include `:online` suffix). */
  model: string;
  /** Optional server tools (e.g. Anthropic web_search). */
  tools?: ToolDefinition[];
}

export interface Settings {
  apiKey: string;
  modelMedium: string;
  modelSmall: string;
  modelLarge: string;
  ghostEnabled: boolean;
  ghostIdleMs: number;
  theme: "light" | "dark";
  /**
   * When true, every LLM request appends `:online` to the model id, which
   * OpenRouter resolves to a web-search-augmented variant of the same model.
   * Costs ~$4 per 1k search results on top of the model's own pricing.
   * https://openrouter.ai/docs/web-search
   */
  webSearchEnabled: boolean;
}

interface SettingsStore extends Settings {
  set: (patch: Partial<Settings>) => void;
  reset: () => void;
  /**
   * Returns the model id for `tier` with the `:online` suffix applied when
   * web search is enabled. Use this everywhere a model id is needed for an
   * LLM call so the toggle propagates with zero per-callsite boilerplate.
   *
   * @deprecated Prefer `route(tier)` which returns model + optional tools.
   */
  effectiveModel: (tier: ModelTier) => string;
  /**
   * Pick the right model id + tool set for the given tier, factoring in the
   * web-search setting. For Anthropic Claude models we attach the native
   * `web_search_20250305` server tool so the *model* decides when to search;
   * for other providers we fall back to OpenRouter's `:online` suffix
   * (always-search). Ghost (small) tier never gets web search — it fires
   * too frequently to make per-call paid search worthwhile.
   */
  route: (tier: ModelTier) => LLMRoute;
}

const envApiKey = (import.meta.env.VITE_OPENROUTER_API_KEY as string | undefined) ?? "";
const envMedium =
  (import.meta.env.VITE_OPENROUTER_MODEL_MEDIUM as string | undefined) ??
  "anthropic/claude-sonnet-4.5";
const envSmall =
  (import.meta.env.VITE_OPENROUTER_MODEL_SMALL as string | undefined) ??
  "anthropic/claude-haiku-4.5";
const envLarge =
  (import.meta.env.VITE_OPENROUTER_MODEL_LARGE as string | undefined) ??
  envMedium;

const defaults: Settings = {
  apiKey: envApiKey,
  modelMedium: envMedium,
  modelSmall: envSmall,
  modelLarge: envLarge,
  ghostEnabled: true,
  ghostIdleMs: 1500,
  theme: "light",
  // Default ON — the heavy lifting is whether the *model* uses search:
  //   - Claude: gets a tool; calls only when needed
  //   - Other:  gets results injected; ignores them when irrelevant
  webSearchEnabled: true,
};

function withOnlineSuffix(modelId: string): string {
  if (!modelId) return modelId;
  if (modelId.endsWith(":online")) return modelId;
  return `${modelId}:online`;
}

export const useSettingsStore = create<SettingsStore>()(
  persist(
    (set, get) => ({
      ...defaults,
      set: (patch) => set((state) => ({ ...state, ...patch })),
      reset: () => set({ ...defaults }),
      effectiveModel: (tier) => get().route(tier).model,
      route: (tier) => {
        const s = get();
        const base =
          tier === "medium"
            ? s.modelMedium
            : tier === "small"
              ? s.modelSmall
              : s.modelLarge;
        // Ghost is too high-frequency to pay for web search every keystroke.
        if (tier === "small" || !s.webSearchEnabled) {
          return { model: base };
        }
        if (isClaudeModel(base)) {
          // Native server tool — model auto-decides when to search.
          return {
            model: base,
            tools: [
              {
                type: "web_search_20250305",
                name: "web_search",
                max_uses: 3,
              },
            ],
          };
        }
        // Non-Claude: append :online so OpenRouter wraps the request.
        return { model: withOnlineSuffix(base) };
      },
    }),
    {
      name: "mindmark-settings",
      // Don't persist defaults verbatim — the user's overrides only.
      partialize: (state) => ({
        apiKey: state.apiKey,
        modelMedium: state.modelMedium,
        modelSmall: state.modelSmall,
        modelLarge: state.modelLarge,
        ghostEnabled: state.ghostEnabled,
        ghostIdleMs: state.ghostIdleMs,
        theme: state.theme,
        webSearchEnabled: state.webSearchEnabled,
      }),
    },
  ),
);
