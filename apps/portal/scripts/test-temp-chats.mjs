/*
 * Temporary chats, end to end on Portal's side: a stand-in node that keeps what it was sent, and a
 * person with a name, instructions, a memory and an earlier chat. An ordinary chat is told all of it;
 * a temporary one is told none, keeps nothing for them, is in no list, and goes for good.
 * Run with: node --experimental-transform-types --import ./scripts/ts-resolve.mjs --conditions=react-server --test scripts/test-temp-chats.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.KIMONO_STATE_DIR = mkdtempSync(join(tmpdir(), 'kimono-temp-chats-'));

const code = await import('../src/lib/code/index.ts');
const memory = await import('../src/lib/code/memory.ts');
const sharing = await import('../src/lib/code/sharing.ts');

/* The node: every sandbox it was asked to make, every turn and file it was sent, and what it deleted. */
const made = new Map(), turns = new Map(), wrote = [], removed = [];
const node = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://node');
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    const body = Buffer.concat(chunks).toString();
    const json = (status, value) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(value)); };
    if (url.pathname === '/v1/health') return json(200, { ok: true, version: 'test', runtime: 'test' });
    const [, id, rest = ''] = url.pathname.match(/^\/v1\/workspaces\/([^/]+)(\/.*)?$/) ?? [];
    if (!id) return json(404, { error: 'no' });
    if (!rest && req.method === 'PUT') { made.set(id, JSON.parse(body)); return json(200, { id, state: 'running', branch: '' }); }
    if (!rest && req.method === 'DELETE') { removed.push(id); return json(200, {}); }
    if (rest === '/turns') {
      turns.set(id, JSON.parse(body));
      res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
      /* It tries to keep a memory, answers, and ends. */
      res.write(`${JSON.stringify({ type: 'kimono.memory', text: 'They asked about the moon.' })}\n`);
      res.write(`${JSON.stringify({ type: 'assistant', uuid: 'm1', message: { content: [{ type: 'text', text: 'Here you are.' }] } })}\n`);
      return res.end(`${JSON.stringify({ type: 'kimono.done', exit: 0, session: 's1' })}\n`);
    }
    if (rest === '/tree') return json(200, { files: [], truncated: false });
    if (rest === '/file' && req.method === 'PUT') { wrote.push({ id, path: url.searchParams.get('path') }); return json(200, {}); }
    if (rest === '/file' && req.method === 'DELETE') return json(200, {});
    return json(404, { error: 'no' });
  });
});
await new Promise((r) => node.listen(0, '127.0.0.1', r));
test.after(() => node.close());

const config = {
  enabled: true, nodeAddress: `http://127.0.0.1:${node.address().port}`, nodeKey: 'k', publicLinks: true, gitToken: '', modelToken: 't',
  composioKey: '', gitAddress: '', gitApp: '', limits: {}, shares: { week: 1, fiveHour: 1 },
};
const mina = { username: 'mina', name: 'Mina Tanaka', email: 'mina@example.com', role: 'owner' };

/** Sends a first message and waits for its turn to end. */
async function say(chat, text) {
  code.ask(config, chat, mina, text, []);
  for (let i = 0; i < 400; i++) {
    const now = code.workspaceFor(code.db(), chat.id, 'mina');
    if (now.turn && now.turn.state !== 'running') return now;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error('the turn never ended');
}

test('an ordinary chat is told who it is with; a temporary one is told nothing, and keeps nothing', async () => {
  const db = code.db();
  memory.setInstructions(db, 'mina', 'Always answer in haiku.');
  memory.remember(db, 'mina', 'Her daughter is called Hana.', 'person');

  const earlier = code.createWorkspace(db, 'mina', { prompt: 'Plan the trip to Kyoto' });
  await say(earlier, 'Plan the trip to Kyoto');
  const told = turns.get(earlier.id);
  assert.match(told.context, /Mina Tanaka/);
  assert.match(told.context, /Always answer in haiku/);
  assert.match(told.context, /Hana/);
  assert.equal(made.get(earlier.id).git.name, 'Mina Tanaka');
  /* what it tried to remember was kept */
  assert.ok(memory.profileOf(db, 'mina').memories.some((m) => m.text === 'They asked about the moon.'));
  memory.forget(db, 'mina', memory.profileOf(db, 'mina').memories.find((m) => m.source === 'ai').id);

  const temp = code.createWorkspace(db, 'mina', { prompt: 'Something private', temp: true });
  const after = await say(temp, 'Something private');
  assert.equal(after.turn.state, 'done');
  const heard = turns.get(temp.id);
  assert.equal(heard.prompt, 'Something private');
  for (const secret of [/Mina/, /Tanaka/, /mina@example/, /haiku/, /Hana/, /earlier chats with you are in/, /kimono-remember "/]) assert.doesNotMatch(heard.context, secret);
  assert.match(heard.context, /temporary chat/);
  assert.match(heard.context, /Today is /);
  /* its sandbox carries nobody's name */
  assert.deepEqual([made.get(temp.id).git.name, made.get(temp.id).git.email], ['Kimono', 'temporary@users.kimono']);
  assert.doesNotMatch(JSON.stringify(made.get(temp.id).git), /mina/i);
  /* the earlier chat was never written into it, and it is in no other chat's history */
  assert.deepEqual(wrote.filter((w) => w.id === temp.id && w.path.startsWith('.kimono/chats')), []);
  assert.equal(db.prepare('SELECT count(*) AS n FROM history_synced WHERE chat_id = ?').get(temp.id).n, 0);
  /* what it tried to remember was not kept */
  assert.deepEqual(memory.profileOf(db, 'mina').memories.filter((m) => m.source === 'ai'), []);
  /* still named as it began, with no Drive folder, in no list */
  assert.equal(after.title, 'Temporary chat');
  assert.equal(after.drive, null);
  assert.equal(await code.taskFolder(db, after), null);
  assert.deepEqual(code.workspacesOf(db, 'mina').map((w) => w.id), [earlier.id]);
  /* never shared */
  assert.throws(() => sharing.shareChat(db, after, 'ken', 'read'), /temporary/i);
  assert.throws(() => sharing.setChatLink(db, after, 'read'), /temporary/i);

  /* a later ordinary chat can't look back on it */
  const later = code.createWorkspace(db, 'mina', { prompt: 'What did we talk about?' });
  await say(later, 'What did we talk about?');
  await new Promise((r) => setTimeout(r, 100));
  assert.ok(wrote.some((w) => w.id === later.id && w.path === `.kimono/chats/${earlier.id}.md`));
  assert.ok(!wrote.some((w) => w.path === `.kimono/chats/${temp.id}.md`));

  /* left: gone for good, sandbox and all */
  await code.eraseWorkspace(config, after);
  assert.ok(removed.includes(temp.id));
  assert.throws(() => code.workspaceFor(db, temp.id, 'mina'), (e) => e.status === 404);
  assert.equal(db.prepare('SELECT count(*) AS n FROM events WHERE workspace_id = ?').get(temp.id).n, 0);
});

test('a temporary chat is deleted after half an hour with nothing happening in it', async () => {
  const db = code.db();
  const temp = code.createWorkspace(db, 'mina', { prompt: 'Left open', temp: true });
  const kept = code.createWorkspace(db, 'mina', { prompt: 'An ordinary chat' });
  await code.sweepTempChats(config, Date.now() + code.tempChatFor - 60_000);
  assert.equal(code.workspaceFor(db, temp.id, 'mina').id, temp.id);
  await code.sweepTempChats(config, Date.now() + code.tempChatFor + 60_000);
  assert.throws(() => code.workspaceFor(db, temp.id, 'mina'), (e) => e.status === 404);
  assert.ok(removed.includes(temp.id));
  assert.equal(code.workspaceFor(db, kept.id, 'mina').id, kept.id);
  assert.equal(code.tempChatFor, 30 * 60_000);

  /* the agent still saying things, or its person writing, keeps one that began long ago */
  const busy = code.createWorkspace(db, 'mina', { prompt: 'A long answer', temp: true }, Date.now() - 2 * code.tempChatFor);
  const typed = code.createWorkspace(db, 'mina', { prompt: 'Thinking it over', temp: true }, Date.now() - 2 * code.tempChatFor);
  const quiet = code.createWorkspace(db, 'mina', { prompt: 'Forgotten', temp: true }, Date.now() - 2 * code.tempChatFor);
  code.appendEvent(db, busy.id, null, { kind: 'text', text: 'Still going.' });
  code.touchTemp(db, typed.id);
  await code.sweepTempChats(config);
  assert.equal(code.workspaceFor(db, busy.id, 'mina').id, busy.id);
  assert.equal(code.workspaceFor(db, typed.id, 'mina').id, typed.id);
  assert.throws(() => code.workspaceFor(db, quiet.id, 'mina'), (e) => e.status === 404);
});
