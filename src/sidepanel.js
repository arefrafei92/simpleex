const elements = {
  empty: document.querySelector("#empty-state"),
  card: document.querySelector("#result-card"),
  selectedText: document.querySelector("#selected-text"),
  sourceTitle: document.querySelector("#source-title"),
  sourceLink: document.querySelector("#source-link"),
  loading: document.querySelector("#loading-state"),
  error: document.querySelector("#error-state"),
  errorMessage: document.querySelector("#error-message"),
  results: document.querySelector("#results"),
  meta: document.querySelector("#meta"),
  save: document.querySelector("#save-bookmark"),
  copy: document.querySelector("#copy-result")
};

let activeTabId = null;
let currentState = null;
let currentCopyText = "";
let refreshSequence = 0;

document.querySelector("#open-settings").addEventListener("click", () => {
  void sendMessage({type: "open-options"});
});

elements.save.addEventListener("click", saveCurrentBookmark);
elements.copy.addEventListener("click", copyCurrentResult);

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === "sidepanel-state-updated") {
    void refresh();
  }
});

chrome.tabs.onActivated.addListener(() => {
  void refresh();
});

chrome.tabs.onUpdated.addListener((tabId) => {
  if (tabId === activeTabId) void refresh();
});

void refresh();

async function refresh() {
  const sequence = ++refreshSequence;
  try {
    const tabs = await chrome.tabs.query({active: true, lastFocusedWindow: true});
    const tab = tabs[0];
    activeTabId = Number.isInteger(tab?.id) ? tab.id : null;

    if (activeTabId === null) {
      currentState = null;
      render();
      return;
    }

    const response = await sendMessage({type: "get-sidepanel-state", tabId: activeTabId});
    if (sequence !== refreshSequence) return;
    currentState = response?.ok ? response.state : null;
    render();
  } catch {
    if (sequence !== refreshSequence) return;
    currentState = null;
    render();
  }
}

function render() {
  const state = currentState;
  const hasState = Boolean(state);
  elements.empty.hidden = hasState;
  elements.card.hidden = !hasState;
  elements.save.hidden = true;
  elements.copy.hidden = true;
  elements.results.replaceChildren();
  currentCopyText = "";

  if (!state) {
    elements.meta.textContent = "Ready when you are";
    return;
  }

  elements.selectedText.textContent = state.text || "";
  elements.sourceTitle.textContent = state.title || state.url || "";
  elements.sourceLink.hidden = !state.url;
  elements.sourceLink.href = state.url || "#";
  elements.loading.hidden = state.status !== "loading";
  elements.error.hidden = state.status !== "error";
  elements.errorMessage.textContent = state.error?.message || "SimpleEx could not complete that request.";

  if (state.status === "ready" && state.analysis) {
    const output = renderAnalysis(state.analysis, state.meta);
    elements.results.replaceChildren(output.fragment);
    currentCopyText = output.copyText;
    elements.save.hidden = !state.url;
    elements.copy.hidden = !output.hasContent;
    elements.meta.textContent = metaLabel(state.meta);
  } else if (state.status === "error") {
    elements.meta.textContent = "Check your provider settings";
  } else {
    elements.meta.textContent = "SimpleEx is reading the selection…";
  }
}

const FEATURE_ORDER_DEFAULT = ["translation", "meaning", "collocations", "explanation", "grammar"];

function renderAnalysis(analysis, meta) {
  const fragment = document.createDocumentFragment();
  const copyParts = ["Selected text: " + (currentState?.text || "")];
  let hasContent = false;
  const order = meta?.featureOrder || FEATURE_ORDER_DEFAULT;

  for (const key of order) {
    if (key === "translation" && analysis.translation) {
      const language = meta?.language || "selected language";
      appendTextSection(fragment, "One-line meaning (" + language + ")", analysis.translation);
      copyParts.push("One-line meaning: " + analysis.translation);
      hasContent = true;
    } else if (key === "meaning" && analysis.meaning) {
      appendTextSection(fragment, "English definition", analysis.meaning);
      copyParts.push("English definition: " + analysis.meaning);
      hasContent = true;
    } else if (key === "collocations" && Array.isArray(analysis.collocations) && analysis.collocations.length) {
      appendCollocationsSection(fragment, analysis.collocations);
      copyParts.push("Collocations:" + String.fromCharCode(10) + analysis.collocations.map((item) => "- " + (item.phrase || "") + ": " + (item.meaning || "") + " — " + (item.example || "")).join(String.fromCharCode(10)));
      hasContent = true;
    } else if (key === "explanation" && analysis.explanation) {
      appendTextSection(fragment, "Teacher explanation", analysis.explanation);
      copyParts.push("Teacher explanation: " + analysis.explanation);
      hasContent = true;
    } else if (key === "grammar" && analysis.grammar) {
      appendGrammarSection(fragment, analysis.grammar);
      copyParts.push("Grammar: " + (analysis.grammar.summary || ""));
      hasContent = true;
    }
  }

  return {fragment, copyText: copyParts.join(String.fromCharCode(10) + String.fromCharCode(10)), hasContent};
}

function appendTextSection(fragment, title, text) {
  const section = createSection(title);
  const paragraph = document.createElement("p");
  paragraph.className = "result-copy";
  paragraph.textContent = text;
  section.append(paragraph);
  fragment.append(section);
}

function appendCollocationsSection(fragment, items) {
  const section = createSection("Collocations");
  const list = document.createElement("div");
  list.className = "collocation-list";

  items.forEach((item) => {
    const card = document.createElement("article");
    card.className = "collocation-card";

    const phrase = document.createElement("strong");
    phrase.textContent = item.phrase || "Natural phrase";
    card.append(phrase);

    if (item.meaning) {
      const meaning = document.createElement("p");
      meaning.textContent = item.meaning;
      card.append(meaning);
    }
    if (item.example) {
      const example = document.createElement("p");
      example.className = "example";
      example.textContent = item.example;
      card.append(example);
    }

    list.append(card);
  });

  section.append(list);
  fragment.append(section);
}

function appendGrammarSection(fragment, grammar) {
  const section = createSection("Grammar");
  if (grammar.summary) {
    const summary = document.createElement("p");
    summary.className = "result-copy";
    summary.textContent = grammar.summary;
    section.append(summary);
  }

  if (Array.isArray(grammar.points) && grammar.points.length) {
    const list = document.createElement("div");
    list.className = "grammar-list";
    grammar.points.forEach((point) => {
      const item = document.createElement("article");
      item.className = "grammar-point";

      if (point.label) {
        const label = document.createElement("strong");
        label.textContent = point.label;
        item.append(label);
      }
      if (point.explanation) {
        const explanation = document.createElement("p");
        explanation.textContent = point.explanation;
        item.append(explanation);
      }
      if (point.example) {
        const example = document.createElement("p");
        example.className = "example";
        example.textContent = point.example;
        item.append(example);
      }
      list.append(item);
    });
    section.append(list);
  }

  fragment.append(section);
}

function createSection(title) {
  const section = document.createElement("section");
  section.className = "result-section";
  const heading = document.createElement("h3");
  heading.textContent = title;
  section.append(heading);
  return section;
}

async function saveCurrentBookmark() {
  if (!currentState?.analysis || !currentState.url) return;

  elements.save.disabled = true;
  elements.save.textContent = "Saving…";
  try {
    const response = await sendMessage({
      type: "save-bookmark",
      bookmark: {
        text: currentState.text,
        title: currentState.title,
        url: currentState.url,
        analysis: currentState.analysis,
        meta: currentState.meta
      }
    });
    elements.save.classList.toggle("saved", Boolean(response?.ok));
    elements.save.textContent = response?.ok ? "Saved" : "Save failed";
  } catch {
    elements.save.textContent = "Save failed";
  } finally {
    elements.save.disabled = false;
  }
}

async function copyCurrentResult() {
  if (!currentCopyText) return;
  elements.copy.disabled = true;
  const copied = await copyText(currentCopyText);
  elements.copy.textContent = copied ? "Copied" : "Copy failed";
  elements.copy.disabled = false;
  setTimeout(() => {
    if (elements.copy) elements.copy.textContent = "Copy";
  }, 1400);
}

function metaLabel(meta) {
  const provider = providerLabel(meta?.provider);
  const language = meta?.language || "selected language";
  return provider + " · " + language + (meta?.truncated ? " · shortened" : "");
}

function providerLabel(provider) {
  return {
    openai: "OpenAI",
    bedrock: "Bedrock",
    gemini: "Gemini",
    openrouter: "OpenRouter"
  }[provider] || "AI";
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

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.append(textarea);
    textarea.select();
    const copied = document.execCommand("copy");
    textarea.remove();
    return copied;
  }
}
