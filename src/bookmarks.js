const list = document.querySelector("#bookmark-list");
const emptyState = document.querySelector("#empty-state");
const count = document.querySelector("#bookmark-count");
const clearButton = document.querySelector("#clear-bookmarks");
let bookmarks = [];

document.addEventListener("DOMContentLoaded", () => {
  void loadBookmarks();
});

clearButton.addEventListener("click", async () => {
  clearButton.disabled = true;
  try {
    const response = await sendMessage({type: "clear-bookmarks"});
    if (response?.ok) {
      bookmarks = [];
      render();
    }
  } finally {
    clearButton.disabled = false;
  }
});

async function loadBookmarks() {
  try {
    const response = await sendMessage({type: "get-bookmarks"});
    if (!response?.ok) throw new Error(response?.error?.message || "Could not load bookmarks.");
    bookmarks = Array.isArray(response.bookmarks) ? response.bookmarks : [];
    render();
  } catch (error) {
    count.textContent = error.message;
  }
}

function render() {
  count.textContent = bookmarks.length + " saved";
  emptyState.hidden = bookmarks.length > 0;
  clearButton.hidden = bookmarks.length === 0;
  list.replaceChildren(...bookmarks.map(renderBookmark));
}

function renderBookmark(bookmark) {
  const card = document.createElement("article");
  card.className = "bookmark-card";

  const header = document.createElement("header");
  header.className = "bookmark-card-header";

  const headerCopy = document.createElement("div");
  const selected = document.createElement("p");
  selected.className = "bookmark-text";
  selected.textContent = bookmark.text;
  headerCopy.append(selected);

  const source = document.createElement("p");
  source.className = "bookmark-source";
  const sourceTitle = document.createElement("span");
  sourceTitle.textContent = bookmark.title || bookmark.url;
  const separator = document.createTextNode(" · ");
  const link = document.createElement("a");
  link.href = bookmark.url;
  link.target = "_blank";
  link.rel = "noreferrer";
  link.textContent = "Open page ↗";
  source.append(sourceTitle, separator, link);
  headerCopy.append(source);

  const deleteButton = document.createElement("button");
  deleteButton.className = "delete-button";
  deleteButton.type = "button";
  deleteButton.textContent = "Delete";
  deleteButton.addEventListener("click", () => {
    void deleteOne(bookmark.id, deleteButton);
  });

  header.append(headerCopy, deleteButton);
  card.append(header);

  const meta = document.createElement("div");
  meta.className = "bookmark-meta";
  meta.textContent = formatDate(bookmark.createdAt) + metaSuffix(bookmark.meta);
  card.append(meta);

  const results = document.createElement("div");
  results.className = "bookmark-results";
  if (bookmark.analysis) {
    results.append(renderAnalysis(bookmark.analysis, bookmark.meta));
  }
  card.append(results);
  return card;
}

const FEATURE_ORDER_DEFAULT = ["translation", "meaning", "collocations", "explanation", "grammar"];

function renderAnalysis(analysis, meta) {
  const fragment = document.createDocumentFragment();
  const order = meta?.featureOrder || FEATURE_ORDER_DEFAULT;

  for (const key of order) {
    if (key === "translation" && analysis.translation) {
      const language = meta?.language || "selected language";
      appendTextSection(fragment, "One-line meaning (" + language + ")", analysis.translation);
    } else if (key === "meaning" && analysis.meaning) {
      appendTextSection(fragment, "English definition", analysis.meaning);
    } else if (key === "collocations" && Array.isArray(analysis.collocations) && analysis.collocations.length) {
      appendCollocationsSection(fragment, analysis.collocations);
    } else if (key === "explanation" && analysis.explanation) {
      appendTextSection(fragment, "Teacher explanation", analysis.explanation);
    } else if (key === "grammar" && analysis.grammar) {
      appendGrammarSection(fragment, analysis.grammar);
    }
  }

  return fragment;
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
  const listElement = document.createElement("div");
  listElement.className = "collocation-list";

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
    listElement.append(card);
  });

  section.append(listElement);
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
    const listElement = document.createElement("div");
    listElement.className = "grammar-list";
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
      listElement.append(item);
    });
    section.append(listElement);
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

async function deleteOne(id, button) {
  button.disabled = true;
  const response = await sendMessage({type: "delete-bookmark", id});
  if (response?.ok) {
    bookmarks = Array.isArray(response.bookmarks) ? response.bookmarks : [];
    render();
  } else {
    button.disabled = false;
  }
}

function formatDate(value) {
  const date = new Date(Number(value));
  return Number.isNaN(date.valueOf())
    ? "Saved"
    : "Saved " + date.toLocaleDateString(undefined, {year: "numeric", month: "short", day: "numeric"});
}

function metaSuffix(meta) {
  const parts = [];
  if (meta?.provider) parts.push(providerLabel(meta.provider));
  if (meta?.language) parts.push(meta.language);
  return parts.length ? " · " + parts.join(" · ") : "";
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
