#!/usr/bin/env node
// Captures real Obsidian, themed with ../../theme.css, on the sample vault.
// Runs a separate Obsidian instance (own user-data dir) so a running Obsidian
// and its vaults are never touched; screenshots it over the DevTools protocol.
// capture.mjs <dark|light> <out.png>
import { spawn } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const [variant, out] = process.argv.slice(2);
if (!["dark", "light"].includes(variant) || !out) {
  console.error("usage: capture.mjs <dark|light> <out.png>");
  process.exit(2);
}
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../..");
const OBSIDIAN = process.env.OBSIDIAN ?? "/Applications/Obsidian.app/Contents/MacOS/Obsidian";
const PORT = 9300 + (variant === "dark" ? 1 : 2);
const W = +(process.env.SHOT_W ?? 1200), H = +(process.env.SHOT_H ?? 940);
// device pixels per CSS pixel: 2 for the README shots, 1 for the 1:1 store thumbnail
const SCALE = +(process.env.SHOT_SCALE ?? 2);

// the vault dir is named 734 so the window reads "palette - 734"
const tmp = mkdtempSync(join(tmpdir(), "734obs-"));
const vault = join(tmp, "734"), data = join(tmp, "data");
cpSync(join(here, "vault"), vault, { recursive: true });
const cfg = join(vault, ".obsidian");
mkdirSync(join(cfg, "themes/734"), { recursive: true });
for (const f of ["theme.css", "manifest.json"]) cpSync(join(root, f), join(cfg, "themes/734", f));
writeFileSync(join(cfg, "app.json"), JSON.stringify({ spellcheck: false }));
writeFileSync(join(cfg, "appearance.json"), JSON.stringify({
  cssTheme: "734", theme: variant === "dark" ? "obsidian" : "moonstone", translucency: false, showRibbon: true,
  interfaceFontFamily: "Iosevka Nerd Font Mono", textFontFamily: "Iosevka Nerd Font Mono",
  monospaceFontFamily: "Iosevka Nerd Font Mono",
}));
mkdirSync(data);
writeFileSync(join(data, "obsidian.json"), JSON.stringify({
  vaults: { shots734: { path: vault, ts: Date.now(), open: true } }, updateDisabled: true,
}));

const app = spawn(OBSIDIAN, [`--user-data-dir=${data}`, `--remote-debugging-port=${PORT}`], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const exited = new Promise((r) => app.once("exit", r));
const cleanup = async () => {
  app.kill();
  await exited; // obsidian writes its state on the way out
  rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
};

try {
  let target;
  for (let i = 0; i < 150 && !target; i++) {
    await sleep(200);
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      target = list.find((t) => t.type === "page" && !t.url.startsWith("devtools"));
    } catch {}
  }
  if (!target) throw new Error("obsidian never exposed a page (is another copy holding the port?)");

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0;
  const pending = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  const send = (method, params = {}) => new Promise((r) => {
    pending.set(++id, r);
    ws.send(JSON.stringify({ id, method, params }));
  });
  const run = async (expr) => {
    const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails));
    return r.result?.result?.value;
  };

  for (let i = 0; i < 150 && !(await run("!!window.app?.workspace?.layoutReady")); i++) await sleep(200);
  await send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: SCALE, mobile: false });
  await run(`(async () => {
    const ws = app.workspace;
    const leaf = ws.getLeaf(false);
    await leaf.openFile(app.vault.getAbstractFileByPath("734.md"), { state: { mode: "source" } });
    ws.iterateRootLeaves((l) => l !== leaf && l.detach());
    ws.setActiveLeaf(leaf, { focus: true });
    ws.leftSplit.expand();
    ws.rightSplit.collapse();
    const explorer = ws.getLeavesOfType("file-explorer")[0];
    if (explorer) {
      ws.revealLeaf(explorer);
      for (const f of ["notes", "journal"]) explorer.view.fileItems[f]?.setCollapsed?.(false);
      explorer.view.revealInFolder?.(app.vault.getAbstractFileByPath("734.md"));
    }
    // caret on the blank line under the intro, so live preview reveals no markup
    const ed = leaf.view.editor;
    ed.setCursor({ line: 1, ch: 0 });
    ed.focus();
    ed.scrollTo(0, 0);
  })()`);
  // park the pointer on empty canvas so no sidebar tooltip shows up in the shot
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: W - 40, y: H - 30 });
  await sleep(1500); // let fonts, highlighting and transitions settle
  const shot = await send("Page.captureScreenshot", { format: "png" });
  writeFileSync(out, Buffer.from(shot.result.data, "base64"));
  ws.close();
} finally {
  await cleanup();
}
