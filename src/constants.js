export const FEATURE_DEFINITIONS = [
  {
    key: "translation",
    label: "One-line meaning",
    description: "Give one concise meaning in your selected language—not a full translation."
  },
  {
    key: "meaning",
    label: "English definition",
    description: "Give a short, clear English definition of the word or phrase."
  },
  {
    key: "collocations",
    label: "Collocations",
    description: "Show natural words and phrases commonly used with it."
  },
  {
    key: "explanation",
    label: "Teacher explanation (English)",
    description: "Explain usage and nuance like an English teacher."
  },
  {
    key: "grammar",
    label: "Grammar",
    description: "Point out useful grammar patterns and examples."
  }
];

export const LANGUAGE_OPTIONS = [
  "Persian (Farsi)",
  "English",
  "Arabic",
  "Chinese (Simplified)",
  "Dutch",
  "French",
  "German",
  "Hindi",
  "Italian",
  "Japanese",
  "Korean",
  "Portuguese",
  "Russian",
  "Spanish",
  "Turkish"
];

export const GEMINI_MODEL_OPTIONS = [
  {value: "gemini-2.5-flash-lite", label: "Gemini 2.5 Flash-Lite (recommended)"},
  {value: "gemini-2.5-flash", label: "Gemini 2.5 Flash"}
];

export const OPENROUTER_MODEL_OPTIONS = [
  {value: "openrouter/free", label: "Free Models Router (recommended)"},
  {value: "meta-llama/llama-3.2-3b-instruct:free", label: "Meta Llama 3.2 3B (free)"}
];

export const DEFAULT_SETTINGS = {
  provider: "openai",
  displayMode: "sidebar",
  language: "Persian (Farsi)",
  openaiApiKey: "",
  openaiModel: "gpt-4o-mini",
  geminiApiKey: "",
  geminiModel: "gemini-2.5-flash-lite",
  openrouterApiKey: "",
  openrouterModel: "openai/gpt-5.6-luna",
  bedrockAuthMode: "aws-credentials",
  bedrockApiKey: "",
  bedrockAccessKeyId: "",
  bedrockSecretAccessKey: "",
  bedrockSessionToken: "",
  bedrockRegion: "us-east-1",
  bedrockModel: "us.anthropic.claude-sonnet-4-6",
  features: {
    translation: true,
    meaning: true,
    collocations: true,
    explanation: true,
    grammar: true
  },
  featureOrder: ["translation", "meaning", "collocations", "explanation", "grammar"]
};

export const FEATURE_ORDER_KEYS = ["translation", "meaning", "collocations", "explanation", "grammar"];

export const MAX_SELECTION_LENGTH = 3000;

export function normalizeSettings(value = {}) {
  const input = value && typeof value === "object" ? value : {};
  const features = input.features && typeof input.features === "object"
    ? input.features
    : {};

  return {
    ...DEFAULT_SETTINGS,
    ...input,
    provider: ["openai", "bedrock", "gemini", "openrouter"].includes(input.provider)
      ? input.provider
      : "openai",
    displayMode: input.displayMode === "popup" ? "popup" : "sidebar",
    language: stringOrDefault(input.language, DEFAULT_SETTINGS.language),
    openaiApiKey: stringOrDefault(input.openaiApiKey, ""),
    openaiModel: stringOrDefault(input.openaiModel, DEFAULT_SETTINGS.openaiModel),
    geminiApiKey: stringOrDefault(input.geminiApiKey, ""),
    geminiModel: stringOrDefault(input.geminiModel, DEFAULT_SETTINGS.geminiModel),
    openrouterApiKey: stringOrDefault(input.openrouterApiKey, ""),
    openrouterModel: stringOrDefault(input.openrouterModel, DEFAULT_SETTINGS.openrouterModel),
    bedrockAuthMode: input.bedrockAuthMode === "api-key" || (!input.bedrockAuthMode && input.bedrockApiKey)
      ? "api-key"
      : "aws-credentials",
    bedrockApiKey: stringOrDefault(input.bedrockApiKey, ""),
    bedrockAccessKeyId: stringOrDefault(input.bedrockAccessKeyId, ""),
    bedrockSecretAccessKey: stringOrDefault(input.bedrockSecretAccessKey, ""),
    bedrockSessionToken: stringOrDefault(input.bedrockSessionToken, ""),
    bedrockRegion: stringOrDefault(input.bedrockRegion, DEFAULT_SETTINGS.bedrockRegion),
    bedrockModel: stringOrDefault(input.bedrockModel, DEFAULT_SETTINGS.bedrockModel),
    features: {
      ...DEFAULT_SETTINGS.features,
      ...Object.fromEntries(
        FEATURE_DEFINITIONS.map(({key}) => [key, features[key] !== false])
      )
    },
    featureOrder: Array.isArray(input.featureOrder)
      ? input.featureOrder.filter((k) => FEATURE_DEFINITIONS.some((f) => f.key === k))
      : DEFAULT_SETTINGS.featureOrder
  };
}

export function enabledFeatures(settings) {
  const normalized = normalizeSettings(settings);
  const orderMap = Object.fromEntries(normalized.featureOrder.map((k, i) => [k, i]));
  return FEATURE_DEFINITIONS
    .filter(({key}) => normalized.features[key])
    .sort((a, b) => (orderMap[a.key] ?? 0) - (orderMap[b.key] ?? 0));
}

export function applyEnabledFeatures(analysis, features) {
  const source = analysis && typeof analysis === "object" ? analysis : {};
  const enabled = new Set(featureKeys(features));

  return {
    translation: enabled.has("translation") ? source.translation ?? null : null,
    meaning: enabled.has("meaning") ? source.meaning ?? null : null,
    collocations: enabled.has("collocations") && Array.isArray(source.collocations) ? source.collocations : [],
    explanation: enabled.has("explanation") ? source.explanation ?? null : null,
    grammar: enabled.has("grammar") ? source.grammar ?? null : null
  };
}

function featureKeys(features) {
  if (Array.isArray(features)) {
    return features.map((feature) => typeof feature === "string" ? feature : feature?.key).filter(Boolean);
  }

  return enabledFeatures(features).map(({key}) => key);
}

function stringOrDefault(value, fallback) {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}
