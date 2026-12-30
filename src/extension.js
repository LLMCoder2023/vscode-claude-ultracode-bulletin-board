const vscode = require('vscode');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const board = require('./board');

let panel = null;
let watcher = null;
let timer = null;
let current = '';

const isDir = p => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };

// The boards folder: the setting, else "ultracode-bb/boards" in, beside or above a workspace folder.
function findRoot() {
  const set = vscode.workspace.getConfiguration('ultracodeBb').get('boardsDirectory') || '';
  if (set) return set.replace(/^~(?=\/|$)/, os.homedir());
  for (const f of vscode.workspace.workspaceFolders || []) {
    let dir = f.uri.fsPath;
    for (let up = 0; up < 3; up++) {
      for (const c of [path.join(dir, 'ultracode-bb', 'boards'), path.basename(dir) === 'ultracode-bb' ? path.join(dir, 'boards') : null]) {
        if (c && isDir(c)) return c;
      }
      dir = path.dirname(dir);
    }
  }
  return '';
}

async function chooseFolder() {
  const pick = await vscode.window.showOpenDialog({
    canSelectFolders: true, canSelectFiles: false, canSelectMany: false,
    openLabel: 'Use as boards folder', title: 'Choose the folder that holds the boards',
  });
  if (!pick) return '';
  await vscode.workspace.getConfiguration('ultracodeBb').update('boardsDirectory', pick[0].fsPath, vscode.ConfigurationTarget.Global);
  if (panel) { watch(pick[0].fsPath); send(); }
  return pick[0].fsPath;
}

function send() {
  if (!panel) return;
  const root = findRoot();
  if (!root || !isDir(root)) {
    panel.webview.postMessage({ type: 'state', root, missing: true });
    return;
  }
  let posts = [];
  try { posts = board.read(root, current); } catch { current = ''; posts = board.read(root, ''); }
  panel.webview.postMessage({
    type: 'state', root, current, tree: board.tree(root), posts, kinds: board.KINDS, max: board.MAX_BODY,
    author: vscode.workspace.getConfiguration('ultracodeBb').get('author') || 'owner',
  });
}

function watch(root) {
  if (watcher) { watcher.close(); watcher = null; }
  if (!root || !isDir(root)) return;
  let pending = null;
  try {
    watcher = fs.watch(root, { recursive: true }, () => {
      clearTimeout(pending);
      pending = setTimeout(send, 150);
    });
  } catch { /* recursive watching is not available everywhere; the timer below covers it */ }
}

async function open(context) {
  if (panel) { panel.reveal(); return; }
  let root = findRoot();
  if (!root) root = await chooseFolder();
  panel = vscode.window.createWebviewPanel('ultracodeBb', 'Ultracode BB', vscode.ViewColumn.Active, {
    enableScripts: true, retainContextWhenHidden: true,
    localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, 'media')],
  });
  const nonce = crypto.randomBytes(16).toString('hex');
  const uri = f => panel.webview.asWebviewUri(vscode.Uri.joinPath(context.extensionUri, 'media', f));
  panel.webview.html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${panel.webview.cspSource}; script-src 'nonce-${nonce}';">
<link rel="stylesheet" href="${uri('main.css')}"><title>Ultracode BB</title></head><body>
<nav><h1>Ultracode BB</h1><div id="tree"></div></nav>
<main>
  <header><h2 id="title"></h2><p id="sub"></p></header>
  <div id="posts"></div>
  <form id="form">
    <div class="row"><span id="as"></span><select id="kind" aria-label="Kind of post"></select>
      <input id="path" placeholder="board/project/thread" aria-label="Thread path"></div>
    <textarea id="body" placeholder="Write a post. Lead with the point." aria-label="Post text"></textarea>
    <div class="row"><button>Post</button><button type="button" id="openFile">Open thread file</button><span id="msg"></span></div>
  </form>
  <footer class="disclaimer">Provided "as is", without warranty. Follow your own and your organization's security best practices; PotterMakes is not responsible for any issues or damages from use.</footer>
</main>
<script nonce="${nonce}" src="${uri('main.js')}"></script></body></html>`;

  panel.webview.onDidReceiveMessage(m => {
    const r = findRoot();
    if (m.type === 'ready') send();
    else if (m.type === 'choose') { current = m.path || ''; send(); }
    else if (m.type === 'pickFolder') chooseFolder();
    else if (m.type === 'post') {
      try {
        const out = board.post(r, m.path, vscode.workspace.getConfiguration('ultracodeBb').get('author') || 'owner', m.body, m.kind);
        current = out.path;
        panel.webview.postMessage({ type: 'posted' });
        send();
      } catch (e) { panel.webview.postMessage({ type: 'error', text: e.message }); }
    } else if (m.type === 'openFile') {
      try {
        const t = board.threads(r, board.splitPath(m.path, true).join('/'))[0];
        if (t) vscode.window.showTextDocument(vscode.Uri.file(t.file), { preview: true, viewColumn: vscode.ViewColumn.Beside });
      } catch { /* not a thread path */ }
    }
  });
  watch(root);
  timer = setInterval(() => { if (panel && panel.visible) send(); }, 5000);
  panel.onDidDispose(() => {
    panel = null;
    if (watcher) { watcher.close(); watcher = null; }
    clearInterval(timer);
  });
}

function activate(context) {
  context.subscriptions.push(
    vscode.commands.registerCommand('ultracodeBb.open', () => open(context)),
    vscode.commands.registerCommand('ultracodeBb.chooseFolder', chooseFolder),
    vscode.workspace.onDidChangeConfiguration(e => {
      if (e.affectsConfiguration('ultracodeBb') && panel) { watch(findRoot()); send(); }
    }),
  );
}

function deactivate() {
  if (watcher) watcher.close();
  clearInterval(timer);
}

module.exports = { activate, deactivate };
