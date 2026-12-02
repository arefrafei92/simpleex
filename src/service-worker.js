import {
  DEFAULT_SETTINGS,
  MAX_SELECTION_LENGTH,
  enabledFeatures,
  normalizeSettings
} from "./constants.js";
import {runAiAnalysis} from "./ai.js";

const BOOKMARKS_KEY = "bookmarks";
const MAX_BOOKMARKS = 100;
const MAX_BOOKMARK_TITLE_LENGTH = 240;
const SIDEBAR_STATE_PREFIX = "simpleex-sidebar-";
const sidebarStates = new Map();
let sidebarRequestSequence = 0;

chrome.runtime.onInstalled.addListener(() => {
  void initialize();
  void refreshOpenTabs();
});

chrome.runtime.onStartup.addListener(() => {
  void ensureContextMenu();
  void refreshOpenTabs();
});

chrome.tabs.onRemoved.addListener((tabId) => {
  void clearSidebarState(tabId);
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.url) void clearSidebarState(tabId);
  if (changeInfo.status === "complete") void injectContentScript(tabId);
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== "simpleex-analyze" || !tab?.id || !info.selectionText) return;

  try {
    // This also makes the context-menu path work in tabs that were already open
    // when the extension was installed and have not been reloaded yet.
    await chrome.scripting.executeScript({
      target: {tabId: tab.id},
      files: ["src/content.js"]
    });
    chrome.tabs.sendMessage(tab.id, {
      type: "analyze-context",
      text: info.selectionText
    }, () => {
      void chrome.runtime.lastError;
    });
  } catch {
    // Protected pages such as chrome:// pages do not accept injected scripts.
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message.type !== "string") return undefined;

  if (message.type === "get-settings") {
    getSettings()
      .then((settings) => sendResponse({ok: true, settings}))
      .catch((error) => sendResponse({ok: false, error: errorMessage(error)}));
    return true;
  }

  if (message.type === "save-settings") {
    saveSettings(message.settings)
      .then((settings) => sendResponse({ok: true, settings}))
      .catch((error) => sendResponse({ok: false, error: errorMessage(error)}));
    return true;
  }

  if (message.type === "analyze-selection") {
    handleAnalyzeRequest(message, sender)
      .then((result) => sendResponse(result))
      .catch((error) => sendResponse({ok: false, error: errorMessage(error)}));
    return true;
  }

  if (message.type === "get-sidepanel-state") {
    getSidebarState(message.tabId ?? sender?.tab?.id)
      .then((state) => sendResponse({ok: true, state}))
      .catch((error) => sendResponse({ok: false, error: errorMessage(error)}));
    return true;
  }

  if (message.type === "clear-sidepanel-state") {
    clearSidebarState(message.tabId ?? sender?.tab?.id)
      .then(() => sendResponse({ok: true}))
      .catch((error) => sendResponse({ok: false, error: errorMessage(error)}));
    return true;
  }

  if (message.type === "get-bookmarks") {
    getBookmarks()
      .then((bookmarks) => sendResponse({ok: true, bookmarks}))
      .catch((error) => sendResponse({ok: false, error: errorMessage(error)}));
    return true;
  }

  if (message.type === "save-bookmark") {
    saveBookmark(message.bookmark)
      .then((bookmark) => sendResponse({ok: true, bookmark}))
      .catch((error) => sendResponse({ok: false, error: errorMessage(error)}));
    return true;
  }

  if (message.type === "delete-bookmark") {
    deleteBookmark(message.id)
      .then((bookmarks) => sendResponse({ok: true, bookmarks}))
      .catch((error) => sendResponse({ok: false, error: errorMessage(error)}));
    return true;
  }

  if (message.type === "clear-bookmarks") {
    clearBookmarks()
      .then(() => sendResponse({ok: true}))
      .catch((error) => sendResponse({ok: false, error: errorMessage(error)}));
    return true;
  }

  if (message.type === "open-options") {
    chrome.runtime.openOptionsPage();
    sendResponse({ok: true});
    return false;
  }

  return undefined;
});

async function initialize() {
  const stored = await chrome.storage.local.get("settings");
  if (!stored.settings) {
    await chrome.storage.local.set({settings: DEFAULT_SETTINGS});
  }
  await ensureContextMenu();
}

async function ensureContextMenu() {
  await new Promise((resolve) => {
    chrome.contextMenus.removeAll(() => resolve());
  });

  chrome.contextMenus.create({
    id: "simpleex-analyze",
    title: "Analyze with SimpleEx",
    contexts: ["selection"]
  });
}

async function refreshOpenTabs() {
  try {
    const tabs = await chrome.tabs.query({});
    await Promise.all(tabs.map((tab) => injectContentScript(tab.id)));
  } catch {
    // Some browser windows can disappear while the tab list is read.
  }
}

async function injectContentScript(tabId) {
  if (!Number.isInteger(tabId)) return;

  try {
    await chrome.scripting.executeScript({
      target: {tabId},
      files: ["src/content.js"]
    });
  } catch {
    // Protected pages and extension pages do not accept injected scripts.
  }
}

async function getSettings() {
  const stored = await chrome.storage.local.get("settings");
  const settings = normalizeSettings(stored.settings);

  if (!stored.settings) {
    await chrome.storage.local.set({settings});
  }

  return settings;
}

async function saveSettings(value) {
  const settings = normalizeSettings(value);
  await chrome.storage.local.set({settings});
  return settings;
}

async function handleAnalyzeRequest(message, sender) {
  const text = normalizeSelection(message.text);
  if (!text) {
    throw new UserError("EMPTY_SELECTION", "Select some text first.");
  }

  const tabId = Number.isInteger(sender?.tab?.id) ? sender.tab.id : null;
  const wantsSidebar = message.displayMode === "sidebar";

  if (wantsSidebar && tabId !== null) {
    const requestId = createSidebarRequestId();
    const opening = openSidebarForTab(tabId);
    await setSidebarState(tabId, {
      id: requestId,
      status: "loading",
      text,
      title: cleanText(message.pageTitle, MAX_BOOKMARK_TITLE_LENGTH),
      url: normalizePageUrl(message.pageUrl),
      analysis: null,
      meta: null,
      error: null
    });

    if (await opening) {
      // Keep this message event alive until the result is stored. A detached
      // task can be stopped when Chrome suspends the service worker.
      await runSidebarAnalysis(tabId, requestId, text);
      return {ok: true, mode: "sidebar"};
    }

    await clearSidebarState(tabId);
  }

  const result = await analyzeSelection(text);
  return {ok: true, mode: "popup", ...result};
}

async function runSidebarAnalysis(tabId, requestId, text) {
  try {
    const result = await analyzeSelection(text);
    const state = await getSidebarState(tabId);
    if (!state || state.id !== requestId) return;

    await setSidebarState(tabId, {
      ...state,
      status: "ready",
      analysis: result.analysis,
      meta: result.meta,
      error: null
    });
  } catch (error) {
    const state = await getSidebarState(tabId);
    if (!state || state.id !== requestId) return;

    await setSidebarState(tabId, {
      ...state,
      status: "error",
      error: errorMessage(error),
      analysis: null
    });
  }

  notifySidepanel(tabId);
}

async function analyzeSelection(value) {
  const text = normalizeSelection(value);
  if (!text) {
    throw new UserError("EMPTY_SELECTION", "Select some text first.");
  }

  const settings = await getSettings();
  if (!enabledFeatures(settings).length) {
    throw new UserError("NO_FEATURES", "Enable at least one study feature in SimpleEx settings.");
  }

  if (settings.provider === "bedrock" && settings.bedrockAuthMode === "api-key" && !settings.bedrockApiKey) {
    throw new UserError("BEDROCK_KEY_MISSING", "Add your Amazon Bedrock bearer API key in SimpleEx settings.");
  }
  if (settings.provider === "bedrock" && settings.bedrockAuthMode === "aws-credentials" && (!settings.bedrockAccessKeyId || !settings.bedrockSecretAccessKey)) {
    throw new UserError("AWS_CREDENTIALS_MISSING", "Add your AWS Access Key ID and Secret Access Key in SimpleEx settings.");
  }
  if (settings.provider === "openai" && !settings.openaiApiKey) {
    throw new UserError("OPENAI_KEY_MISSING", "Add your OpenAI API key in SimpleEx settings.");
  }
  if (settings.provider === "gemini" && !settings.geminiApiKey) {
    throw new UserError("GEMINI_KEY_MISSING", "Add your Gemini API key in SimpleEx settings.");
  }
  if (settings.provider === "openrouter" && !settings.openrouterApiKey) {
    throw new UserError("OPENROUTER_KEY_MISSING", "Add your OpenRouter API key in SimpleEx settings.");
  }

  const analysis = await runAiAnalysis(text, settings);
  return {
    analysis,
    meta: {
      provider: settings.provider,
      language: settings.language,
      truncated: String(value || "").length > MAX_SELECTION_LENGTH,
      featureOrder: settings.featureOrder
    }
  };
}

function normalizeSelection(value) {
  return typeof value === "string" ? value.trim().slice(0, MAX_SELECTION_LENGTH) : "";
}

function openSidebarForTab(tabId) {
  if (!chrome.sidePanel || typeof chrome.sidePanel.open !== "function") {
    return Promise.resolve(false);
  }

  try {
    // Invoke this immediately while the selection/context-menu user gesture is
    // still active. Chrome may reject the promise when the gesture is absent.
    return Promise.resolve(chrome.sidePanel.open({tabId}))
      .then(() => true)
      .catch(() => false);
  } catch {
    return Promise.resolve(false);
  }
}

function createSidebarRequestId() {
  sidebarRequestSequence += 1;
  return String(Date.now()) + "-" + sidebarRequestSequence;
}

function sidebarStateKey(tabId) {
  return SIDEBAR_STATE_PREFIX + tabId;
}

async function setSidebarState(tabId, state) {
  const numericTabId = Number(tabId);
  if (!Number.isInteger(numericTabId)) return;

  sidebarStates.set(numericTabId, state);
  const session = getSessionStorage();
  if (!session) return;

  try {
    await session.set({[sidebarStateKey(numericTabId)]: state});
  } catch {
    // The in-memory state is still available while this service worker lives.
  }
}

async function getSidebarState(tabId) {
  const numericTabId = Number(tabId);
  if (!Number.isInteger(numericTabId)) return null;
  if (sidebarStates.has(numericTabId)) return sidebarStates.get(numericTabId);

  const session = getSessionStorage();
  if (!session) return null;

  try {
    const key = sidebarStateKey(numericTabId);
    const stored = await session.get(key);
    const state = stored[key] || null;
    if (state) sidebarStates.set(numericTabId, state);
    return state;
  } catch {
    return null;
  }
}

async function clearSidebarState(tabId) {
  const numericTabId = Number(tabId);
  if (!Number.isInteger(numericTabId)) return;

  sidebarStates.delete(numericTabId);
  const session = getSessionStorage();
  if (!session) return;

  try {
    await session.remove(sidebarStateKey(numericTabId));
  } catch {
    // Nothing else is needed if session storage is unavailable.
  }
}

function getSessionStorage() {
  return chrome.storage?.session || null;
}

function notifySidepanel(tabId) {
  chrome.runtime.sendMessage({type: "sidepanel-state-updated", tabId}, () => {
    void chrome.runtime.lastError;
  });
}

async function getBookmarks() {
  const stored = await chrome.storage.local.get(BOOKMARKS_KEY);
  return Array.isArray(stored[BOOKMARKS_KEY])
    ? stored[BOOKMARKS_KEY].map(normalizeBookmark).filter(Boolean)
    : [];
}

async function saveBookmark(value) {
  const bookmark = normalizeBookmark(value);
  if (!bookmark) {
    throw new UserError("INVALID_BOOKMARK", "SimpleEx can only save a bookmark with an http(s) page link.");
  }

  const bookmarks = await getBookmarks();
  const duplicate = bookmarks.find((item) => item.text === bookmark.text && item.url === bookmark.url);
  const saved = duplicate
    ? {...duplicate, ...bookmark, id: duplicate.id, createdAt: duplicate.createdAt}
    : bookmark;
  const next = [saved, ...bookmarks.filter((item) => item.id !== saved.id)].slice(0, MAX_BOOKMARKS);
  await chrome.storage.local.set({[BOOKMARKS_KEY]: next});
  return saved;
}

async function deleteBookmark(value) {
  const id = typeof value === "string" ? value : "";
  const bookmarks = await getBookmarks();
  const next = bookmarks.filter((item) => item.id !== id);
  await chrome.storage.local.set({[BOOKMARKS_KEY]: next});
  return next;
}

async function clearBookmarks() {
  await chrome.storage.local.remove(BOOKMARKS_KEY);
}

function normalizeBookmark(value) {
  if (!value || typeof value !== "object") return null;

  const text = cleanText(value.text, MAX_SELECTION_LENGTH);
  const url = normalizePageUrl(value.url);
  if (!text || !url) return null;

  const analysis = normalizeBookmarkAnalysis(value.analysis);
  const meta = value.meta && typeof value.meta === "object"
    ? {
      provider: cleanText(value.meta.provider, 30),
      language: cleanText(value.meta.language, 80),
      truncated: Boolean(value.meta.truncated),
      featureOrder: Array.isArray(value.meta.featureOrder) ? value.meta.featureOrder : undefined
    }
    : null;

  return {
    id: cleanText(value.id, 120) || createBookmarkId(),
    text,
    title: cleanText(value.title, MAX_BOOKMARK_TITLE_LENGTH) || url,
    url,
    createdAt: Number.isFinite(Number(value.createdAt)) ? Number(value.createdAt) : Date.now(),
    analysis,
    meta
  };
}

function normalizeBookmarkAnalysis(value) {
  if (!value || typeof value !== "object") return null;

  const collocations = Array.isArray(value.collocations)
    ? value.collocations
      .filter((item) => item && typeof item === "object")
      .slice(0, 5)
      .map((item) => ({
        phrase: cleanText(item.phrase, 240),
        meaning: cleanText(item.meaning, 500),
        example: cleanText(item.example, 500)
      }))
      .filter((item) => item.phrase || item.meaning || item.example)
    : [];
  const grammar = value.grammar && typeof value.grammar === "object"
    ? {
      summary: cleanText(value.grammar.summary, 800),
      points: Array.isArray(value.grammar.points)
        ? value.grammar.points
          .filter((item) => item && typeof item === "object")
          .slice(0, 4)
          .map((item) => ({
            label: cleanText(item.label, 160),
            explanation: cleanText(item.explanation, 500),
            example: cleanText(item.example, 500)
          }))
          .filter((item) => item.label || item.explanation || item.example)
        : []
    }
    : null;

  return {
    translation: cleanText(value.translation, 500) || null,
    meaning: cleanText(value.meaning, 800) || null,
    collocations,
    explanation: cleanText(value.explanation, 1200) || null,
    grammar
  };
}

function normalizePageUrl(value) {
  if (typeof value !== "string") return "";

  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : "";
  } catch {
    return "";
  }
}

function cleanText(value, maxLength) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function createBookmarkId() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return "bookmark-" + Date.now() + "-" + Math.random().toString(16).slice(2);
}

function errorMessage(error) {
  if (error instanceof UserError || error?.userMessage) {
    return {code: error.code || "ERROR", message: error.userMessage || error.message};
  }

  return {code: "ERROR", message: "SimpleEx could not complete that request."};
}

class UserError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "UserError";
    this.code = code;
    this.userMessage = message;
  }
}
