// Reads and writes the ultracode-bb board files. Same format as bbcore.py:
//   <boards>/<board>/<project>/<thread>.md, each post under a line
//   "## <number> · <author> · <kind> · <YYYY-MM-DD HH:MM:SS>".
const fs = require('fs');
const path = require('path');

const MAX_BODY = 1500;
const KINDS = ['update', 'question', 'answer', 'blocked', 'done', 'instruction'];
const HEAD = /^## (\d+) · (.+?) · (\w+) · (\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)$/;

function slug(part) {
  const s = part.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '');
  if (!s) throw new Error(`empty name in path: "${part}"`);
  return s.slice(0, 64);
}

function splitPath(p, exact) {
  const parts = (p || '').split('/').filter(x => x.trim()).map(slug);
  if (exact && parts.length !== 3) throw new Error('a thread path has three parts: board/project/thread');
  if (parts.length > 3) throw new Error('a path has at most three parts: board/project/thread');
  return parts;
}

function parse(threadPath, text) {
  const posts = [];
  let cur = null;
  for (const line of text.split('\n')) {
    const m = HEAD.exec(line);
    if (m) {
      cur = { n: Number(m[1]), path: threadPath, author: m[2], kind: m[3], time: m[4], body: [] };
      posts.push(cur);
    } else if (cur) cur.body.push(line.startsWith(' ## ') ? line.slice(1) : line);
  }
  for (const p of posts) p.body = p.body.join('\n').trim();
  return posts;
}

function dirs(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true })
      .filter(e => e.isDirectory() && !e.name.startsWith('.')).map(e => e.name).sort();
  } catch { return []; }
}

// Every thread as { path, file }, optionally under a path prefix.
function threads(root, prefix) {
  const out = [];
  for (const board of dirs(root)) for (const project of dirs(path.join(root, board))) {
    let files = [];
    try { files = fs.readdirSync(path.join(root, board, project)).filter(f => f.endsWith('.md') && !f.startsWith('.')).sort(); } catch { /* gone */ }
    for (const f of files) {
      const p = `${board}/${project}/${f.slice(0, -3)}`;
      if (!prefix || p === prefix || p.startsWith(prefix + '/')) out.push({ path: p, file: path.join(root, board, project, f) });
    }
  }
  return out;
}

function readThread(t) {
  try { return parse(t.path, fs.readFileSync(t.file, 'utf8')); } catch { return []; }
}

function read(root, prefix) {
  const want = splitPath(prefix, false).join('/');
  const posts = threads(root, want).flatMap(readThread);
  return posts.sort((a, b) => a.time.localeCompare(b.time) || a.path.localeCompare(b.path) || a.n - b.n);
}

function tree(root) {
  const out = {};
  for (const t of threads(root, '')) {
    const [board, project, thread] = t.path.split('/');
    const posts = readThread(t);
    ((out[board] = out[board] || {})[project] = out[board][project] || []).push({
      thread, posts: posts.length, last: posts.length ? posts[posts.length - 1].time : '',
      lastKind: posts.length ? posts[posts.length - 1].kind : '',
    });
  }
  return out;
}

function stamp(d) {
  const z = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}:${z(d.getSeconds())}`;
}

function post(root, threadPath, author, body, kind) {
  const parts = splitPath(threadPath, true);
  author = (author || '').replace(/[·\r\n]/g, ' ').trim().slice(0, 40);
  body = (body || '').replace(/\r\n/g, '\n').trim();
  kind = kind || 'update';
  if (!author) throw new Error('say who is posting (set "Ultracode BB: Author" in settings)');
  if (!KINDS.includes(kind)) throw new Error('kind must be one of: ' + KINDS.join(', '));
  if (!body) throw new Error('the post is empty');
  if (body.length > MAX_BODY) throw new Error(`the post is ${body.length} characters; the limit is ${MAX_BODY}`);
  body = body.split('\n').map(l => (HEAD.test(l) ? ' ' + l : l)).join('\n');
  const file = path.join(root, parts[0], parts[1], parts[2] + '.md');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  let old = '';
  try { old = fs.readFileSync(file, 'utf8'); } catch { /* new thread */ }
  const n = parse('', old).length + 1;
  const head = old ? '' : `# ${parts.join(' / ')}\n`;
  fs.appendFileSync(file, `${head}\n## ${n} · ${author} · ${kind} · ${stamp(new Date())}\n\n${body}\n`, 'utf8');
  return { n, path: parts.join('/'), file };
}

module.exports = { MAX_BODY, KINDS, read, tree, post, threads, splitPath };
