import {
  FEATURE_DEFINITIONS,
  LANGUAGE_OPTIONS,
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

const fields = {
  openaiApiKey: document.querySelector("#openai-api-key"),
  openaiModel: document.querySelector("#openai-model"),
  geminiApiKey: document.querySelector("#gemini-api-key"),
  geminiModel: document.querySelector("#gemini-model"),
  openrouterApiKey: document.querySelector("#openrouter-api-key"),
  openrouterModel: document.querySelector("#openrouter-model"),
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
  const currentlyHidden = languageOptions.hidden;
  languageOptions.hidden = !currentlyHidden;
  languageSelect.classList.toggle("open", currentlyHidden);
  languageSelect.setAttribute("aria-expanded", String(currentlyHidden));
  if (currentlyHidden) {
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
    wrapper.draggable = false;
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
    handle.addEventListener("mousedown", () => { wrapper.draggable = true; });

    wrapper.addEventListener("dragstart", (e) => {
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", key);
      wrapper.classList.add("dragging");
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

      const allItems = [...featureList.querySelectorAll(".feature-item")];
      const draggedIndex = allItems.indexOf(dragged);
      const targetIndex = allItems.indexOf(wrapper);

      if (draggedIndex < targetIndex) {
        wrapper.after(dragged);
      } else {
        wrapper.before(dragged);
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
  fields.geminiModel.value = settings.geminiModel;
  fields.openrouterApiKey.value = settings.openrouterApiKey;
  fields.openrouterModel.value = settings.openrouterModel;
  fields.bedrockApiKey.value = settings.bedrockApiKey;
  fields.bedrockAccessKeyId.value = settings.bedrockAccessKeyId;
  fields.bedrockSecretAccessKey.value = settings.bedrockSecretAccessKey;
  fields.bedrockSessionToken.value = settings.bedrockSessionToken;
  fields.bedrockRegion.value = settings.bedrockRegion;
  fields.bedrockModel.value = settings.bedrockModel;

  document.querySelector(`input[name="bedrock-auth"][value="${settings.bedrockAuthMode}"]`).checked = true;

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
    geminiModel: fields.geminiModel.value,
    openrouterApiKey: fields.openrouterApiKey.value,
    openrouterModel: fields.openrouterModel.value,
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
    if (!settings.geminiModel) return "Enter a Gemini model ID before saving.";
  }

  if (settings.provider === "openrouter") {
    if (!settings.openrouterApiKey) return "Add an OpenRouter API key before saving.";
    if (!settings.openrouterModel) return "Enter an OpenRouter model ID before saving.";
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
  updateBedrockAuthFields();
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