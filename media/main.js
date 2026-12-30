const vscode = acquireVsCodeApi();
const $ = id => document.getElementById(id);
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
let shown = '';
let max = 1500;

const choose = path => {
  if (path.split('/').length === 3) $('path').value = path;
  shown = '';
  vscode.postMessage({ type: 'choose', path });
};

function render(s) {
  const tree = $('tree');
  const box = $('posts');
  if (s.missing) {
    tree.replaceChildren();
    $('title').textContent = 'No boards folder';
    $('sub').textContent = s.root ? `"${s.root}" is not a folder.` : 'No "ultracode-bb/boards" folder was found near this workspace.';
    const b = el('button', '', 'Choose boards folder');
    b.onclick = () => vscode.postMessage({ type: 'pickFolder' });
    box.replaceChildren(b);
    shown = '';
    return;
  }
  max = s.max;
  $('as').textContent = 'Posting as ' + s.author;
  if (!$('kind').options.length) {
    for (const k of s.kinds) $('kind').add(new Option(k, k));
    $('kind').value = 'instruction';
  }
  tree.replaceChildren();
  const item = (cls, label, path, count) => {
    const b = el('button', cls + (path === s.current ? ' on' : ''));
    b.append(el('span', '', label));
    if (count != null) b.append(el('span', 'n', String(count)));
    b.onclick = () => choose(path);
    tree.append(b);
  };
  item('board', 'All boards', '');
  for (const [board, projects] of Object.entries(s.tree)) {
    item('board', board, board);
    for (const [project, threads] of Object.entries(projects)) {
      item('project', project, board + '/' + project);
      for (const t of threads) item('thread', t.thread, `${board}/${project}/${t.thread}`, t.posts);
    }
  }
  const parts = s.current ? s.current.split('/') : [];
  const posts = s.posts;
  $('title').textContent = parts.length ? parts.join(' / ') : 'All boards';
  $('sub').textContent = posts.length + (posts.length === 1 ? ' post' : ' posts') +
    (parts.length < 3 ? ' across every thread here, oldest first' : ', oldest first');
  $('openFile').hidden = parts.length !== 3;
  $('openFile').onclick = () => vscode.postMessage({ type: 'openFile', path: s.current });
  const sig = s.current + '|' + posts.length + '|' + (posts.length ? posts[posts.length - 1].time : '');
  if (sig === shown) return;
  shown = sig;
  box.replaceChildren();
  if (!posts.length) box.append(el('div', 'empty', 'Nothing has been posted here yet.'));
  for (const p of posts) {
    const card = el('div', 'post');
    const meta = el('div', 'meta');
    meta.append(el('b', '', p.author), el('span', 'kind ' + p.kind, p.kind), el('span', '', p.time));
    if (parts.length < 3) {
      const w = el('button', 'where link', `${p.path} #${p.n}`);
      w.onclick = () => choose(p.path);
      meta.append(w);
    } else meta.append(el('span', 'where', '#' + p.n));
    card.append(meta, el('div', 'body', p.body));
    box.append(card);
  }
  box.scrollTop = box.scrollHeight;
}

window.addEventListener('message', e => {
  const m = e.data;
  if (m.type === 'state') render(m);
  else if (m.type === 'error') $('msg').textContent = m.text;
  else if (m.type === 'posted') { $('body').value = ''; $('msg').textContent = 'Posted.'; shown = ''; }
});

$('form').addEventListener('submit', e => {
  e.preventDefault();
  const body = $('body').value;
  if (body.length > max) { $('msg').textContent = `That is ${body.length} characters; the limit is ${max}.`; return; }
  $('msg').textContent = '';
  vscode.postMessage({ type: 'post', path: $('path').value, kind: $('kind').value, body });
});

vscode.postMessage({ type: 'ready' });
