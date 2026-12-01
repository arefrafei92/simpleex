import {FEATURE_DEFINITIONS, normalizeSettings} from "./constants.js";

const providerValue = document.querySelector("#provider-value");
const languageValue = document.querySelector("#language-value");
const displayValue = document.querySelector("#display-value");
const featuresValue = document.querySelector("#features-value");
const setupMessage = document.querySelector("#setup-message");
const statusDot = document.querySelector("#status-dot");

document.querySelector("#open-settings").addEventListener("click", () => {
  void sendMessage({type: "open-options"});
  window.close();
});

document.querySelector("#open-bookmarks").addEventListener("click", () => {
  void chrome.tabs.create({url: chrome.runtime.getURL("src/bookmarks.html")});
  window.close();
});

initialize();

async function initialize() {
  try {
    const response = await sendMessage({type: "get-settings"});
    if (!response?.ok) throw new Error(response?.error?.message || "Could not load settings.");

    const settings = normalizeSettings(response.settings);
    const features = FEATURE_DEFINITIONS
      .filter(({key}) => settings.features[key])
      .map(({label}) => label);

    providerValue.textContent = providerLabel(settings.provider);
    languageValue.textContent = settings.language;
    displayValue.textContent = settings.displayMode === "sidebar" ? "Browser sidebar" : "Popover";
    featuresValue.textContent = features.length ? features.join(", ") : "None selected";

    const configured = isProviderConfigured(settings);

    statusDot.classList.add(configured ? "ready" : "needs-setup");
    statusDot.title = configured ? "SimpleEx is ready" : "Add a provider key in settings";
    if (!configured) {
      setupMessage.hidden = false;
      setupMessage.textContent = "Add a provider key to start analyzing selected text.";
    }
  } catch (error) {
    statusDot.classList.add("needs-setup");
    statusDot.title = "Settings unavailable";
    setupMessage.hidden = false;
    setupMessage.textContent = error.message;
  }
}

function isProviderConfigured(settings) {
  if (settings.provider === "bedrock") {
    return Boolean(settings.bedrockModel && settings.bedrockRegion && (settings.bedrockAuthMode === "api-key"
      ? settings.bedrockApiKey
      : settings.bedrockAccessKeyId && settings.bedrockSecretAccessKey));
  }
  if (settings.provider === "gemini") {
    return Boolean(settings.geminiApiKey && settings.geminiModel);
  }
  if (settings.provider === "openrouter") {
    return Boolean(settings.openrouterApiKey && settings.openrouterModel);
  }
  return Boolean(settings.openaiApiKey && settings.openaiModel);
}

function providerLabel(provider) {
  return {
    openai: "OpenAI",
    bedrock: "Amazon Bedrock",
    gemini: "Google Gemini",
    openrouter: "OpenRouter"
  }[provider] || "AI provider";
}

function sendMessage(message) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(message, (response) => {
      const runtimeError = chrome.runtime.lastError;
      if (runtimeError) {
        reject(new Error(runtimeError.message));
        return;
      }
      resolve(response);
    });
  });
}
