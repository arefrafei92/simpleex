import {
  FEATURE_DEFINITIONS,
  FEATURE_ORDER_KEYS,
  GEMINI_MODEL_OPTIONS,
  LANGUAGE_OPTIONS,
  OPENROUTER_MODEL_OPTIONS,
  normalizeSettings
} from "./constants.js";

const form = document.querySelector("#settings-form");
const featureList = document.querySelector("#feature-list");
const featureCount = document.querySelector("#feature-count");
const status = document.querySelector("#status");
const openAiFields = document.querySelector("#openai-fields");
const geminiFields = document.querySelector("#gemini-fields");
const openRouterFields = document.querySelector("#openrouter-fields");
const bedrockFields = document.querySelector("#bedrock-fields");
const awsCredentialFields = document.querySelector("#aws-credentials-fields");
const bedrockApiKeyFields = document.querySelector("#bedrock-api-key-fields");
const geminiCustomModelFields = document.querySelector("#gemini-custom-model-fields");
const openRouterCustomModelFields = document.querySelector("#openrouter-custom-model-fields");

const fields = {
  openaiApiKey: document.querySelector("#openai-api-key"),
  openaiModel: document.querySelector("#openai-model"),
  geminiApiKey: document.querySelector("#gemini-api-key"),
  geminiModel: document.querySelector("#gemini-model"),
  geminiCustomModel: document.querySelector("#gemini-custom-model"),
  openrouterApiKey: document.querySelector("#openrouter-api-key"),
  openrouterModel: document.querySelector("#openrouter-model"),
  openrouterCustomModel: document.querySelector("#openrouter-custom-model"),
  bedrockApiKey: document.querySelector("#bedrock-api-key"),
  bedrockAccessKeyId: document.querySelector("#bedrock-access-key-id"),
  bedrockSecretAccessKey: document.querySelector("#bedrock-secret-access-key"),
  bedrockSessionToken: document.querySelector("#bedrock-session-token"),
  bedrockRegion: document.querySelector("#bedrock-region"),
  bedrockModel: document.querySelector("#bedrock-model")
};

// ── Custom language dropdown ──────────────────────────────────────────
const languageSelect = document.querySelector("#language-select");
const languageValue = document.querySelector("#language-value");
const languageOptions = document.querySelector("#language-options");
let languageChoice = "";

function buildLanguageDropdown() {
  LANGUAGE_OPTIONS.forEach((label) => {
    const option = document.createElement("div");
    option.className = "custom-select-option";
    option.role = "option";
    option.dataset.value = label;
    option.textContent = label;
    option.addEventListener("click", (e) => {
      e.stopPropagation();
      selectLanguage(label);
    });
    languageOptions.append(option);
  });

  languageSelect.addEventListener("click", toggleDropdown);
  languageSelect.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      toggleDropdown();
    } else if (e.key === "Escape") {
      closeDropdown();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      navigateOptions(e.key === "ArrowDown" ? 1 : -1);
    }
  });

  document.addEventListener("click", (e) => {
    if (!languageSelect.contains(e.target)) closeDropdown();
  });
}

function toggleDropdown() {
  const open = languageOptions.hidden;
  languageSelect.classList.toggle("open", open);
  languageOptions.hidden = open;
  languageSelect.setAttribute("aria-expanded", String(open));
  if (open) {
    const selected = languageOptions.querySelector('[aria-selected="true"]');
    if (selected) selected.scrollIntoView({block: "nearest"});
  }
}

function closeDropdown() {
  languageSelect.classList.remove("open");
  languageOptions.hidden = true;
  languageSelect.setAttribute("aria-expanded", "false");
}

function selectLanguage(value) {
  languageChoice = value;
  languageValue.textContent = value;
  languageOptions.querySelectorAll('[aria-selected="true"]').forEach((el) => el.removeAttribute("aria-selected"));
  const opt = languageOptions.querySelector(`[data-value="${value}"]`);
  if (opt) opt.setAttribute("aria-selected", "true");
  closeDropdown();
}

function navigateOptions(direction) {
  const items = [...languageOptions.querySelectorAll(".custom-select-option")];
  const current = items.findIndex((el) => el.getAttribute("aria-selected") === "true");
  const next = Math.max(0, Math.min(items.length - 1, current === -1 ? 0 : current + direction));
  if (current !== -1) items[current].removeAttribute("aria-selected");
  items[next].setAttribute("aria-selected", "true");
  items[next].scrollIntoView({block: "nearest"});
  languageValue.textContent = items[next].dataset.value;
  languageChoice = items[next].dataset.value;
}

// ── Drag-and-drop feature list ────────────────────────────────────────
function renderFeatures(order) {
  const fragment = document.createDocumentFragment();
  const orderedDefs = order
    ? order.map((key) => FEATURE_DEFINITIONS.find((f) => f.key === key)).filter(Boolean)
    : FEATURE_DEFINITIONS;

  orderedDefs.forEach(({key, label, description}) => {
    const wrapper = document.createElement("label");
    wrapper.className = "feature-item";
    wrapper.draggable = false; // set true only when more than one is checked
    wrapper.dataset.featureKey = key;
    wrapper.innerHTML = `
      <div class="feature-drag-handle" aria-label="Drag to reorder">⠿</div>
      <input type="checkbox" data-feature="${key}">
      <span class="feature-copy">
        <span class="feature-name">${label}</span>
        <span class="feature-description">${description}</span>
      </span>
    `;

    const handle = wrapper.querySelector(".feature-drag-handle");
    handle.addEventListener("mousedown", (e) => {
      // Only enable dragging via the handle
      wrapper.draggable = true;
      // Reset after the drag completes regardless
    });

    wrapper.addEventListener("dragstart", (e) => {
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", key);
      wrapper.classList.add("dragging");
      // Give other items drag affordance
      featureList.querySelectorAll(".feature-item").forEach((item) => {
        if (item !== wrapper) item.classList.add("drag-target");
      });
    });

    wrapper.addEventListener("dragend", () => {
      wrapper.classList.remove("dragging");
      wrapper.draggable = false;
      featureList.querySelectorAll(".feature-item").forEach((item) => {
        item.classList.remove("drag-target", "drag-over");
      });
    });

    wrapper.addEventListener("dragover", (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      wrapper.classList.add("drag-over");
    });

    wrapper.addEventListener("dragleave", () => {
      wrapper.classList.remove("drag-over");
    });

    wrapper.addEventListener("drop", (e) => {
      e.preventDefault();
      wrapper.classList.remove("drag-over");
      const draggedKey = e.dataTransfer.getData("text/plain");
      if (!draggedKey || draggedKey === key) return;

      const dragged = featureList.querySelector(`[data-feature-key="${draggedKey}"]`);
      if (!dragged) return;

      const target = wrapper;
      const parent = featureList;
      const allItems = [...parent.querySelectorAll(".feature-item")];
      const draggedIndex = allItems.indexOf(dragged);
      const targetIndex = allItems.indexOf(target);

      if (draggedIndex < targetIndex) {
        target.after(dragged);
      } else {
        target.before(dragged);
      }

      updateFeatureCount();
    });

    fragment.append(wrapper);
  });

  featureList.replaceChildren(fragment);
  featureList.addEventListener("change", updateFeatureCount);
}

function currentFeatureOrder() {
  return [...featureList.querySelectorAll(".feature-item")].map(
    (item) => item.dataset.featureKey
  );
}

// ── Initialization ────────────────────────────────────────────────────
initialize();

async function initialize() {
  buildLanguageDropdown();
  renderFeatures();

  try {
    const response = await sendMessage({type: "get-settings"});
    if (!response?.ok) throw new Error(response?.error?.message || "Could not load settings.");
    populateForm(response.settings);
  } catch (error) {
    showStatus(error.message, true);
  }
}

function populateForm(value) {
  const settings = normalizeSettings(value);
  selectLanguage(settings.language);
  document.querySelector(`input[name="provider"][value="${settings.provider}"]`).checked = true;
  document.querySelector(`input[name="display-mode"][value="${settings.displayMode}"]`).checked = true;
  fields.openaiApiKey.value = settings.openaiApiKey;
  fields.openaiModel.value = settings.openaiModel;
  fields.geminiApiKey.value = settings.geminiApiKey;
  setModelSelection(fields.geminiModel, fields.geminiCustomModel, settings.geminiModel, GEMINI_MODEL_OPTIONS);
  fields.openrouterApiKey.value = settings.openrouterApiKey;
  setModelSelection(fields.openrouterModel, fields.openrouterCustomModel, settings.openrouterModel, OPENROUTER_MODEL_OPTIONS);
  fields.bedrockApiKey.value = settings.bedrockApiKey;
  fields.bedrockAccessKeyId.value = settings.bedrockAccessKeyId;
  fields.bedrockSecretAccessKey.value = settings.bedrockSecretAccessKey;
  fields.bedrockSessionToken.value = settings.bedrockSessionToken;
  fields.bedrockRegion.value = settings.bedrockRegion;
  fields.bedrockModel.value = settings.bedrockModel;

  document.querySelector(`input[name="bedrock-auth"][value="${settings.bedrockAuthMode}"]`).checked = true;

  // Re-render features in the stored order
  renderFeatures(settings.featureOrder);
  document.querySelectorAll("[data-feature]").forEach((input) => {
    input.checked = Boolean(settings.features[input.dataset.feature]);
  });

  updateProviderFields();
  updateFeatureCount();
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const settings = collectForm();
  const validationError = validate(settings);
  if (validationError) {
    showStatus(validationError, true);
    return;
  }

  const saveButton = form.querySelector(".save-button");
  saveButton.disabled = true;
  saveButton.textContent = "Saving…";

  try {
    const response = await sendMessage({type: "save-settings", settings});
    if (!response?.ok) throw new Error(response?.error?.message || "Could not save settings.");
    populateForm(response.settings);
    showStatus("Settings saved. Highlight text on any webpage to try SimpleEx.");
  } catch (error) {
    showStatus(error.message, true);
  } finally {
    saveButton.disabled = false;
    saveButton.textContent = "Save settings";
  }
});

document.querySelectorAll("input[name=provider]").forEach((input) => {
  input.addEventListener("change", updateProviderFields);
});

document.querySelectorAll("input[name=bedrock-auth]").forEach((input) => {
  input.addEventListener("change", updateBedrockAuthFields);
});

fields.geminiModel.addEventListener("change", updateGeminiModelFields);
fields.openrouterModel.addEventListener("change", updateOpenRouterModelFields);

function collectForm() {
  const provider = document.querySelector("input[name=provider]:checked")?.value || "openai";
  const displayMode = document.querySelector("input[name=display-mode]:checked")?.value || "sidebar";
  const bedrockAuthMode = document.querySelector("input[name=bedrock-auth]:checked")?.value || "aws-credentials";
  const features = Object.fromEntries(
    FEATURE_DEFINITIONS.map(({key}) => [
      key,
      Boolean(document.querySelector(`[data-feature="${key}"]`)?.checked)
    ])
  );

  return normalizeSettings({
    provider,
    displayMode,
    language: languageChoice,
    openaiApiKey: fields.openaiApiKey.value,
    openaiModel: fields.openaiModel.value,
    geminiApiKey: fields.geminiApiKey.value,
    geminiModel: readModelSelection(fields.geminiModel, fields.geminiCustomModel),
    openrouterApiKey: fields.openrouterApiKey.value,
    openrouterModel: readModelSelection(fields.openrouterModel, fields.openrouterCustomModel),
    bedrockAuthMode,
    bedrockApiKey: fields.bedrockApiKey.value,
    bedrockAccessKeyId: fields.bedrockAccessKeyId.value,
    bedrockSecretAccessKey: fields.bedrockSecretAccessKey.value,
    bedrockSessionToken: fields.bedrockSessionToken.value,
    bedrockRegion: fields.bedrockRegion.value,
    bedrockModel: fields.bedrockModel.value,
    features,
    featureOrder: currentFeatureOrder()
  });
}

function validate(settings) {
  if (!Object.values(settings.features).some(Boolean)) {
    return "Enable at least one study section.";
  }

  if (settings.provider === "openai") {
    if (!settings.openaiApiKey) return "Add an OpenAI API key before saving.";
    if (!settings.openaiModel) return "Add an OpenAI model name before saving.";
  }

  if (settings.provider === "gemini") {
    if (!settings.geminiApiKey) return "Add a Gemini API key before saving.";
    if (fields.geminiModel.value === "custom" && !fields.geminiCustomModel.value.trim()) return "Enter a custom Gemini model ID.";
    if (!settings.geminiModel) return "Choose a Gemini model before saving.";
  }

  if (settings.provider === "openrouter") {
    if (!settings.openrouterApiKey) return "Add an OpenRouter API key before saving.";
    if (fields.openrouterModel.value === "custom" && !fields.openrouterCustomModel.value.trim()) return "Enter a custom OpenRouter model ID.";
    if (!settings.openrouterModel) return "Choose an OpenRouter model before saving.";
  }

  if (settings.provider === "bedrock") {
    if (settings.bedrockAuthMode === "api-key" && !settings.bedrockApiKey) return "Add an Amazon Bedrock API key before saving.";
    if (settings.bedrockAuthMode === "aws-credentials" && (!settings.bedrockAccessKeyId || !settings.bedrockSecretAccessKey)) return "Add your AWS Access Key ID and Secret Access Key before saving.";
    if (!settings.bedrockRegion || !settings.bedrockModel) return "Add a Bedrock region and model ID before saving.";
  }

  return "";
}

function updateProviderFields() {
  const provider = document.querySelector("input[name=provider]:checked")?.value || "openai";
  openAiFields.hidden = provider !== "openai";
  geminiFields.hidden = provider !== "gemini";
  openRouterFields.hidden = provider !== "openrouter";
  bedrockFields.hidden = provider !== "bedrock";
  updateGeminiModelFields();
  updateOpenRouterModelFields();
  updateBedrockAuthFields();
}

function populateModelSelect(select, options) {
  select.replaceChildren(
    ...options.map(({value, label}) => new Option(label, value)),
    new Option("Custom model ID…", "custom")
  );
}

function setModelSelection(select, customInput, model, options) {
  const isPreset = options.some((option) => option.value === model);
  select.value = isPreset ? model : "custom";
  customInput.value = isPreset ? "" : model;
}

function readModelSelection(select, customInput) {
  return select.value === "custom" ? customInput.value : select.value;
}

function updateGeminiModelFields() {
  geminiCustomModelFields.hidden = fields.geminiModel.value !== "custom";
}

function updateOpenRouterModelFields() {
  openRouterCustomModelFields.hidden = fields.openrouterModel.value !== "custom";
}

function updateBedrockAuthFields() {
  const authMode = document.querySelector("input[name=bedrock-auth]:checked")?.value || "aws-credentials";
  awsCredentialFields.hidden = authMode !== "aws-credentials";
  bedrockApiKeyFields.hidden = authMode !== "api-key";
}

function updateFeatureCount() {
  const enabled = [...document.querySelectorAll("[data-feature]")].filter((input) => input.checked).length;
  featureCount.textContent = `${enabled} enabled`;
}

function showStatus(message, isError = false) {
  status.textContent = message;
  status.classList.toggle("error", isError);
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