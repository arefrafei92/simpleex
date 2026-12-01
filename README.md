# SimpleEx 0.3.4

SimpleEx is a Chrome Manifest V3 extension for learning from real web pages. Highlight text, select **SimpleEx**, and receive the study sections you enabled:

- a short English definition;
- natural English collocations;
- an English-teacher explanation of usage and nuance;
- grammar notes and examples;
- an optional one-line meaning in your selected language.

You can choose **Browser sidebar** or **Popover** in settings. Results can be saved as bookmarks with the selected text, explanation, and the original page link. Open the extension popup and choose **Bookmarks** to revisit them.

Selecting new text replaces the current popover or sidebar result. Sidebar state is kept separately for each browser tab, so changing tabs follows that tab's latest selection.

## Install locally

1. Open `chrome://extensions` in Chrome.
2. Enable **Developer mode**.
3. Choose **Load unpacked**.
4. Select this `simpleex` folder.
5. Open the SimpleEx toolbar popup and choose **Open settings**.
6. Select a language, choose the sidebar or popover, enable the sections you want, choose a provider, and save the settings.

After loading or updating the extension, reload the webpage you are testing. Chrome does not inject a newly installed content script into tabs that were already open. The right-click context-menu path can inject SimpleEx into an eligible existing tab automatically.

The extension also adds **Analyze with SimpleEx** to the right-click menu when text is selected.

The default result layout is the Chrome side panel. If Chrome cannot open the side panel for a particular page or gesture, SimpleEx falls back to the popover so the analysis is still visible.

## Provider settings

### OpenAI

Enter an OpenAI API key and a model available to your project. The extension calls the OpenAI Chat Completions endpoint from its service worker.

### Google Gemini

Enter a Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey) and choose a Gemini model. `gemini-2.5-flash-lite` is the default fast, low-cost option.

### OpenRouter

Enter an OpenRouter API key and choose a model. **Free Models Router** uses `openrouter/free` to select an available free model automatically. You can also select the example free Llama model or enter any OpenRouter model ID through **Custom model ID**.

### Amazon Bedrock

Choose either:

- **AWS access keys**: enter an AWS Access Key ID, Secret Access Key, optional Session Token, AWS Region, and model ID. SimpleEx signs the Converse request with AWS Signature V4.
- **Bedrock API key**: enter an Amazon Bedrock bearer API key, AWS Region, and model ID.

The model must be enabled for the AWS account and region.

## Security note

This version is designed for personal/local use. Keys are stored in Chrome `storage.local` and are not written into the source files, but a browser extension that calls an AI API directly cannot provide the same secret protection as a backend. AWS long-term credentials are especially sensitive: use a least-privilege IAM principal, prefer temporary credentials when possible, set usage limits, rotate keys, and do not distribute the extension folder after saving a key.

For a public release, replace direct provider calls with a small authenticated backend relay and keep provider keys on the server.
