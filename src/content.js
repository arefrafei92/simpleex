(() => {
  if (globalThis.__simpleexLoaded) return;
  globalThis.__simpleexLoaded = true;

  const ROOT_ID = "__simpleex_extension__";
  const MAX_PREVIEW_LENGTH = 260;
  const FEATURE_ORDER = ["translation", "meaning", "collocations", "explanation", "grammar"];
  const FEATURE_LABELS = {
    translation: "One-line meaning",
    meaning: "English definition",
    collocations: "Collocations",
    explanation: "Teacher explanation",
    grammar: "Grammar"
  };

  let ui = null;
  let selectionTimer = null;
  let activeSelection = null;
  let requestId = 0;
  let displayMode = "sidebar";

  void chrome.storage.local.get("settings").then(({settings}) => {
    if (settings?.displayMode === "popup" || settings?.displayMode === "sidebar") {
      displayMode = settings.displayMode;
    }
  }).catch(() => {});

  chrome.storage.onChanged.addListener((changes, areaName) => {
    const nextMode = changes.settings?.newValue?.displayMode;
    if (areaName === "local" && (nextMode === "popup" || nextMode === "sidebar")) {
      displayMode = nextMode;
    }
  });

  document.addEventListener("selectionchange", scheduleSelectionCheck, true);
  document.addEventListener("mouseup", scheduleSelectionCheck, true);
  document.addEventListener("mousedown", handleDocumentMouseDown, true);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") hideUi();
  }, true);
  window.addEventListener("resize", () => {
    if (!ui?.panelOpen && ui?.host.style.display === "block" && activeSelection) {
      placeUi(activeSelection.rect);
    }
  }, true);
  window.addEventListener("scroll", () => {
    if (!ui?.panelOpen && ui?.host.style.display === "block" && activeSelection) {
      placeUi(activeSelection.rect);
    }
  }, true);

  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type === "analyze-context" && message.text) {
      const info = readSelectionInfo();
      startAnalysis(message.text, info?.rect || centerRect());
    }
  });

  function scheduleSelectionCheck() {
    clearTimeout(selectionTimer);
    selectionTimer = setTimeout(() => {
      const info = readSelectionInfo();
      if (!info) {
        if (!ui?.panelOpen) hideUi();
        return;
      }

      if (ui?.panelOpen && info.text === activeSelection?.text) return;
      activeSelection = info;
      showAction(info.rect);
    }, 240);
  }

  function readSelectionInfo() {
    const activeElement = document.activeElement;
    if (isTextControl(activeElement)) {
      if (activeElement.type === "password") return null;

      const start = activeElement.selectionStart;
      const end = activeElement.selectionEnd;
      const value = typeof start === "number" && typeof end === "number"
        ? activeElement.value.slice(start, end).trim()
        : "";

      if (!value) return null;
      return {text: value, rect: toRect(activeElement.getBoundingClientRect())};
    }

    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || !selection.rangeCount) return null;

    const text = selection.toString().trim();
    if (!text) return null;

    const range = selection.getRangeAt(0);
    if (isInsideUi(range.commonAncestorContainer)) return null;

    const rect = range.getBoundingClientRect();
    if (!rect.width && !rect.height) return null;

    return {text, rect: toRect(rect)};
  }

  function isTextControl(element) {
    return element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement;
  }

  function isInsideUi(node) {
    if (!ui?.host) return false;
    const element = node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement;
    return Boolean(element && (element === ui.host || ui.host.contains(element)));
  }

  function ensureUi() {
    if (ui) return ui;

    const host = document.createElement("div");
    host.id = ROOT_ID;
    host.style.position = "fixed";
    host.style.display = "none";
    host.style.zIndex = "2147483647";
    host.style.width = "min(420px, calc(100vw - 24px))";
    host.style.pointerEvents = "none";

    const shadow = host.attachShadow({mode: "closed"});
    const style = document.createElement("style");
    style.textContent = getUiStyles();
    shadow.append(style);

    const shell = document.createElement("div");
    shell.className = "shell";
    shell.innerHTML = `
      <button class="action" type="button" aria-label="Study selected text with SimpleEx">
        <span class="action-icon">✦</span>
        <span class="action-label">SimpleEx</span>
      </button>
      <section class="panel" hidden aria-live="polite">
        <header class="panel-header">
          <div class="brand"><span class="brand-mark">✦</span><span>SimpleEx</span></div>
          <button class="close" type="button" aria-label="Close SimpleEx">×</button>
        </header>
        <div class="selected-text"></div>
        <div class="loading-state" hidden>
          <span class="spinner"></span>
          <span>Reading the sentence…</span>
        </div>
        <div class="error-state" hidden>
          <p class="error-message"></p>
          <button class="settings-button" type="button">Open settings</button>
        </div>
        <div class="results"></div>
        <footer class="panel-footer">
          <span class="meta"></span>
          <div class="footer-actions">
            <button class="bookmark-button" type="button" hidden>Save</button>
            <button class="copy-button" type="button">Copy</button>
          </div>
        </footer>
      </section>
    `;
    shadow.append(shell);
    document.documentElement.append(host);

    ui = {
      host,
      action: shell.querySelector(".action"),
      actionLabel: shell.querySelector(".action-label"),
      panel: shell.querySelector(".panel"),
      close: shell.querySelector(".close"),
      selectedText: shell.querySelector(".selected-text"),
      loading: shell.querySelector(".loading-state"),
      error: shell.querySelector(".error-state"),
      errorMessage: shell.querySelector(".error-message"),
      settingsButton: shell.querySelector(".settings-button"),
      results: shell.querySelector(".results"),
      meta: shell.querySelector(".meta"),
      bookmarkButton: shell.querySelector(".bookmark-button"),
      copyButton: shell.querySelector(".copy-button"),
      panelOpen: false,
      busy: false,
      copyText: "",
      currentAnalysis: null,
      currentMeta: null
    };

    ui.action.addEventListener("mousedown", (event) => event.preventDefault());
    ui.action.addEventListener("click", () => {
      if (activeSelection && !ui.busy) {
        startAnalysis(activeSelection.text, activeSelection.rect);
      }
    });
    ui.close.addEventListener("click", hideUi);
    ui.settingsButton.addEventListener("click", () => {
      void sendMessage({type: "open-options"});
      hideUi();
    });
    ui.bookmarkButton.addEventListener("click", async () => {
      if (!ui.currentAnalysis || !activeSelection) return;

      ui.bookmarkButton.disabled = true;
      ui.bookmarkButton.textContent = "Saving…";
      try {
        const response = await sendMessage({
          type: "save-bookmark",
          bookmark: {
            text: activeSelection.text,
            title: document.title,
            url: location.href,
            analysis: ui.currentAnalysis,
            meta: ui.currentMeta
          }
        });
        if (!response?.ok) {
          ui.bookmarkButton.textContent = "Save failed";
          return;
        }
        ui.bookmarkButton.classList.add("saved");
        ui.bookmarkButton.textContent = "Saved";
      } catch {
        ui.bookmarkButton.textContent = "Save failed";
      } finally {
        ui.bookmarkButton.disabled = false;
      }
    });
    ui.copyButton.addEventListener("click", async () => {
      if (!ui.copyText) return;
      const copied = await copyText(ui.copyText);
      ui.copyButton.textContent = copied ? "Copied" : "Copy failed";
      setTimeout(() => {
        if (ui) ui.copyButton.textContent = "Copy";
      }, 1400);
    });

    return ui;
  }

  function showAction(rect) {
    const view = ensureUi();
    view.panelOpen = false;
    view.panel.hidden = true;
    view.action.hidden = false;
    view.action.disabled = false;
    view.actionLabel.textContent = "SimpleEx";
    view.bookmarkButton.hidden = true;
    view.bookmarkButton.classList.remove("saved");
    view.bookmarkButton.textContent = "Save";
    view.host.style.display = "block";
    placeUi(rect);
  }

  async function startAnalysis(text, rect) {
    const view = ensureUi();
    const currentRequest = ++requestId;
    activeSelection = {text: String(text).trim(), rect: toRect(rect)};
    view.panelOpen = true;
    view.busy = true;
    view.action.hidden = true;
    view.action.disabled = true;
    view.actionLabel.textContent = "Analyzing…";
    view.panel.hidden = false;
    view.selectedText.textContent = previewText(activeSelection.text);
    view.loading.hidden = false;
    view.error.hidden = true;
    view.results.replaceChildren();
    view.copyButton.hidden = true;
    view.bookmarkButton.hidden = true;
    view.bookmarkButton.classList.remove("saved");
    view.bookmarkButton.textContent = "Save";
    view.currentAnalysis = null;
    view.currentMeta = null;
    view.meta.textContent = "";
    view.host.style.display = "block";
    placeUi(activeSelection.rect);

    try {
      const response = await sendMessage({
        type: "analyze-selection",
        text: activeSelection.text,
        displayMode,
        pageUrl: location.href,
        pageTitle: document.title
      });

      if (currentRequest !== requestId || !ui) return;
      view.busy = false;
      view.action.disabled = false;
      view.actionLabel.textContent = "SimpleEx";

      if (!response?.ok) {
        showError(response?.error?.message || "SimpleEx could not complete that request.");
        return;
      }

      if (response.mode === "sidebar") {
        hideUi();
        return;
      }

      renderAnalysis(response);
    } catch (error) {
      if (currentRequest !== requestId || !ui) return;
      view.busy = false;
      view.action.disabled = false;
      view.actionLabel.textContent = "SimpleEx";
      showError(error?.message || "SimpleEx could not reach the AI provider.");
    }
  }

  function renderAnalysis(response) {
    const view = ensureUi();
    const analysis = response.analysis || {};
    view.currentAnalysis = analysis;
    view.currentMeta = response.meta || null;
    const fragment = document.createDocumentFragment();
    const copyParts = [`Selected text: ${activeSelection.text}`];
    const order = response.meta?.featureOrder || FEATURE_ORDER;

    for (const key of order) {
      if (key === "translation" && analysis.translation) {
        const language = response.meta?.language || "selected language";
        appendTextSection(fragment, "One-line meaning (" + language + ")", analysis.translation);
        copyParts.push(`One-line meaning: ${analysis.translation}`);
      } else if (key === "meaning" && analysis.meaning) {
        appendTextSection(fragment, "English definition", analysis.meaning);
        copyParts.push(`English definition: ${analysis.meaning}`);
      } else if (key === "collocations" && Array.isArray(analysis.collocations) && analysis.collocations.length) {
        appendCollocationsSection(fragment, analysis.collocations);
        copyParts.push(`Collocations:\n${analysis.collocations.map((item) => `- ${item.phrase}: ${item.meaning} — ${item.example}`).join("\n")}`);
      } else if (key === "explanation" && analysis.explanation) {
        appendTextSection(fragment, "Teacher explanation", analysis.explanation);
        copyParts.push(`Teacher explanation: ${analysis.explanation}`);
      } else if (key === "grammar" && analysis.grammar) {
        appendGrammarSection(fragment, analysis.grammar);
        copyParts.push(`Grammar: ${analysis.grammar.summary || ""}`);
      }
    }

    view.loading.hidden = true;
    view.error.hidden = true;
    view.results.replaceChildren(fragment);
    view.copyText = copyParts.join("\n\n");
    view.copyButton.hidden = copyParts.length === 1;
    view.bookmarkButton.hidden = copyParts.length === 1 || !/^https?:/i.test(location.href);
    view.bookmarkButton.classList.remove("saved");
    view.bookmarkButton.textContent = "Save";

    const provider = providerLabel(response.meta?.provider);
    const truncated = response.meta?.truncated ? " · selection shortened" : "";
    view.meta.textContent = `${provider} · ${response.meta?.language || "selected language"}${truncated}`;
  }

  function providerLabel(provider) {
    return {
      openai: "OpenAI",
      bedrock: "Bedrock",
      gemini: "Gemini",
      openrouter: "OpenRouter"
    }[provider] || "AI";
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

  function showError(message) {
    const view = ensureUi();
    view.loading.hidden = true;
    view.results.replaceChildren();
    view.error.hidden = false;
    view.errorMessage.textContent = message;
    view.copyButton.hidden = true;
    view.bookmarkButton.hidden = true;
    view.currentAnalysis = null;
    view.currentMeta = null;
    view.meta.textContent = "Check your provider settings";
  }

  function handleDocumentMouseDown(event) {
    if (!ui || ui.host.contains(event.target)) return;
    if (ui.host.style.display === "block") hideUi();
  }

  function hideUi() {
    clearTimeout(selectionTimer);
    requestId += 1;
    activeSelection = null;
    if (!ui) return;
    ui.busy = false;
    ui.panelOpen = false;
    ui.host.style.display = "none";
  }

  function placeUi(rect) {
    const view = ensureUi();
    const width = Math.min(420, Math.max(220, window.innerWidth - 24));
    const left = Math.min(
      Math.max(12, rect.left),
      Math.max(12, window.innerWidth - width - 12)
    );
    let top = rect.bottom + 10;

    if (view.panelOpen) {
      const panelHeight = Math.min(620, Math.max(220, window.innerHeight - 24));
      const bottomLimit = window.innerHeight - 12;
      if (top + panelHeight > bottomLimit) {
        top = rect.top - panelHeight - 10;
      }
      top = Math.min(top, bottomLimit - panelHeight);
    } else if (top > window.innerHeight - 56) {
      top = Math.max(12, rect.top - 52);
    }

    view.host.style.width = `${width}px`;
    view.host.style.left = `${Math.round(left)}px`;
    view.host.style.top = `${Math.round(Math.max(12, top))}px`;
  }

  function centerRect() {
    const left = Math.max(12, window.innerWidth / 2 - 10);
    const top = Math.max(12, window.innerHeight / 2 - 10);
    return {left, top, right: left, bottom: top, width: 0, height: 0};
  }

  function toRect(rect) {
    if (!rect) return centerRect();
    return {
      left: Number(rect.left) || 0,
      top: Number(rect.top) || 0,
      right: Number(rect.right) || 0,
      bottom: Number(rect.bottom) || 0,
      width: Number(rect.width) || 0,
      height: Number(rect.height) || 0
    };
  }

  function previewText(text) {
    return text.length > MAX_PREVIEW_LENGTH
      ? `${text.slice(0, MAX_PREVIEW_LENGTH).trim()}…`
      : text;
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

  function getUiStyles() {
    return `
      :host {
        all: initial;
        color: #23211f;
        font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        font-size: 14px;
        line-height: 1.45;
      }
      *, *::before, *::after { box-sizing: border-box; }
      button { font: inherit; }
      .shell { display: flex; flex-direction: column; gap: 10px; align-items: flex-start; pointer-events: none; }
      .action, .panel { pointer-events: auto; }
      .action {
        align-items: center;
        background: #2a2927;
        border: 0;
        border-radius: 999px;
        box-shadow: 0 9px 24px rgba(36, 31, 26, .22), 0 2px 6px rgba(36, 31, 26, .18);
        color: #fffaf1;
        cursor: pointer;
        display: inline-flex;
        gap: 7px;
        padding: 9px 14px 9px 11px;
        transition: transform .16s ease, background .16s ease;
      }
      .action:hover { background: #12110f; transform: translateY(-1px); }
      .action:disabled { cursor: wait; opacity: .82; }
      .action-icon, .brand-mark { color: #ffc857; }
      .action-icon { font-size: 15px; line-height: 1; }
      .panel {
        background: #fffdf9;
        border: 1px solid rgba(42, 41, 39, .11);
        border-radius: 18px;
        box-shadow: 0 18px 60px rgba(37, 31, 23, .24), 0 3px 10px rgba(37, 31, 23, .1);
        display: flex;
        flex-direction: column;
        max-height: min(620px, calc(100vh - 24px));
        overflow: hidden;
        width: 100%;
      }
      [hidden] { display: none !important; }
      .panel-header, .panel-footer { align-items: center; display: flex; justify-content: space-between; }
      .panel-header { border-bottom: 1px solid #f0ebe1; padding: 13px 15px 11px; }
      .brand { align-items: center; display: flex; font-size: 13px; font-weight: 750; gap: 7px; letter-spacing: .01em; }
      .brand-mark { font-size: 16px; }
      .close { background: transparent; border: 0; color: #817a70; cursor: pointer; font-size: 22px; line-height: 1; padding: 0 2px; }
      .close:hover { color: #23211f; }
      .selected-text { background: #f8f2e7; border-radius: 10px; color: #655e53; font-size: 12px; margin: 12px 15px 0; max-height: 65px; overflow: auto; padding: 9px 10px; white-space: pre-wrap; }
      .loading-state { align-items: center; color: #6c655b; display: flex; gap: 9px; padding: 28px 16px; }
      .spinner { animation: simpleex-spin .8s linear infinite; border: 2px solid #eadfcd; border-radius: 50%; border-top-color: #e39a1e; height: 15px; width: 15px; }
      @keyframes simpleex-spin { to { transform: rotate(360deg); } }
      .results { flex: 1; min-height: 0; overflow: auto; padding: 2px 15px 10px; }
      .result-section { border-bottom: 1px solid #f0ebe1; padding: 13px 0; }
      .result-section:last-child { border-bottom: 0; }
      h3 { color: #37332e; font-size: 12px; letter-spacing: .045em; margin: 0 0 5px; text-transform: uppercase; }
      .result-copy, .collocation-card p, .grammar-point p { color: #4e4941; font-size: 13px; margin: 0; white-space: pre-wrap; }
      .collocation-list, .grammar-list { display: grid; gap: 8px; }
      .collocation-card, .grammar-point { background: #fbf7f0; border-radius: 10px; padding: 9px 10px; }
      .collocation-card strong, .grammar-point strong { color: #282622; display: block; font-size: 13px; margin-bottom: 2px; }
      .collocation-card .example, .grammar-point .example { color: #777066; font-style: italic; margin-top: 5px; }
     .error-state { padding: 22px 15px 18px; }
     .error-message { color: #a24a35; font-size: 13px; margin: 0 0 12px; }
     .settings-button, .copy-button { border: 0; border-radius: 8px; cursor: pointer; font-size: 12px; font-weight: 700; }
     .settings-button { background: #2a2927; color: #fffaf1; padding: 8px 11px; }
     .panel-footer { border-top: 1px solid #f0ebe1; gap: 10px; padding: 9px 15px; }
     .meta { color: #968d80; font-size: 11px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
     .copy-button { background: #f4ead7; color: #806021; padding: 6px 9px; }
     .copy-button:hover { background: #eadbbd; }
      .footer-actions { align-items: center; display: flex; gap: 6px; }
      .bookmark-button { background: #2a2927; border: 0; border-radius: 8px; color: #fffaf1; cursor: pointer; font-size: 12px; font-weight: 700; padding: 6px 9px; }
      .bookmark-button:hover { background: #12110f; }
      .bookmark-button.saved { background: #5b8061; }
      .bookmark-button:disabled { cursor: wait; opacity: .7; }
    `;
  }
})();
