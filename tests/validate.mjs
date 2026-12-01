import {execFileSync} from "node:child_process";
import {existsSync, readFileSync} from "node:fs";
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const manifestPath = resolve(root, "manifest.json");
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));

const requiredFiles = [
  manifest.background.service_worker,
  manifest.action.default_popup,
  manifest.options_page,
  manifest.side_panel.default_path,
  "src/bookmarks.html",
  ...manifest.content_scripts.flatMap((item) => item.js)
];

for (const relativePath of requiredFiles) {
  const filePath = resolve(root, relativePath);
  if (!existsSync(filePath)) throw new Error(`Missing extension file: ${relativePath}`);
}

for (const filePath of [
  resolve(root, "src/constants.js"),
  resolve(root, "src/ai.js"),
  resolve(root, "src/service-worker.js"),
  resolve(root, "src/content.js"),
  resolve(root, "src/options.js"),
  resolve(root, "src/popup.js"),
  resolve(root, "src/sidepanel.js"),
  resolve(root, "src/bookmarks.js")
]) {
  execFileSync(process.execPath, ["--check", filePath], {stdio: "inherit"});
}

const {applyEnabledFeatures} = await import("../src/constants.js");
const filtered = applyEnabledFeatures({
  translation: "یک معنی",
  meaning: "a short definition",
  collocations: [{phrase: "make sense", meaning: "be understandable", example: "That makes sense."}],
  explanation: "Use it when something is logical.",
  grammar: {summary: "verb + object", points: []}
}, [{key: "translation"}, {key: "explanation"}]);

if (filtered.translation !== "یک معنی" || filtered.explanation !== "Use it when something is logical.") {
  throw new Error("Enabled study sections should stay in the result.");
}
if (filtered.meaning !== null || filtered.grammar !== null || filtered.collocations.length !== 0) {
  throw new Error("Disabled study sections should be removed from the result.");
}

if (manifest.manifest_version !== 3) throw new Error("SimpleEx must use Manifest V3.");
if (!manifest.permissions.includes("storage")) throw new Error("Storage permission is required.");
if (!manifest.permissions.includes("contextMenus")) throw new Error("Context-menu permission is required.");
if (!manifest.permissions.includes("sidePanel")) throw new Error("Side panel permission is required.");

console.log(`SimpleEx validation passed (${requiredFiles.length} extension files checked).`);
