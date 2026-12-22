import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.KIMONO_STATE_DIR = mkdtempSync(join(tmpdir(), 'kimono-together-'));
/* Another build of the web player can be put through the same evening (PARTY_CLIENT=<path>). */
const { PartyPlayer } = await import(process.env.PARTY_CLIENT ?? '../src/app/(shell)/music/party-client.ts');

const tune = (n, duration = 200) => ({ key: `dz:${n}`, title: `Song ${n}`, artists: [{ key: 'dz:9', name: 'A' }], album: null, duration, isrc: null, explicit: false, rank: 0 });

/* ── Friends, asks and invites, on the server's own code ───────────────── */

test('friends can be asked, whatever they show; a guest\'s own friends can be let in', async (t) => {
  /* No songs are really fetched: what the party asks for ahead of time is only noted. */
  const online = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('offline'); };
  t.after(() => { globalThis.fetch = online; });
  /* The names and faces; nobody signs in here. */
  globalThis.kimonoPeople = { at: Date.now() + 3600_000, people: ['ana', 'ben', 'cy', 'dee'].map((username) => ({ username, name: username, picture: null })) };
  const { friendsDb } = await import('../src/lib/friends/index.ts');
  const F = await import('../src/lib/friends/model.ts');
  const M = await import('../src/lib/music/index.ts');
  const L = await import('../src/lib/music/party-live.ts');
  const { askToListen, answerListenAsk, listenAsksOf } = await import('../src/lib/music/asks.ts');
  const db = friendsDb();
  const friends = (a, b) => { F.askFriend(db, a, b); F.answerFriend(db, b, a, true); };
  friends('ana', 'ben'); friends('ben', 'cy');
  const put = M.musicDb().prepare('INSERT INTO tracks (key, data, updated_at) VALUES (?, ?, ?)');
  for (const t of [tune(1), tune(2)]) put.run(t.key, JSON.stringify(t), Date.now());
  const cfg = { enabled: true };

  await assert.rejects(askToListen('dee', 'ana'), /only ask friends/);
  /* Ana hasn't said whether friends see her listening, so they don't: Ben is still her friend. He can ask, and isn't told whether she's playing. */
  const ask = await askToListen('ben', 'ana');
  assert.equal(ask.answer, 'waiting');
  const id = await L.startParty(cfg, 'ana', ['dz:1', 'dz:2'], 0, 30, []);
  answerListenAsk('ana', ask.id, { yes: true, partyId: id });
  assert.equal((await listenAsksOf('ben')).outgoing[0].partyId, id);
  F.decideSharing(db, 'ana', 'music', ['playing']);

  /* Ben's in; Cy is his friend, not Ana's. */
  await assert.rejects(L.partyNow(id, 'cy'), (e) => e.status === 403);
  assert.equal((await L.act(cfg, id, 'ben', { client: 'client-ben', type: 'status', state: 'ready', key: 'dz:1', duration: 195 })).status, 200);
  assert.equal((await L.act(cfg, id, 'ben', { client: 'client-ben', type: 'invite', usernames: ['dee'] })).status, 403);
  assert.equal((await L.act(cfg, id, 'ben', { client: 'client-ben', type: 'invite', usernames: ['cy'] })).status, 200);
  assert.equal((await L.partyNow(id, 'cy')).state.length.seconds, 195);

  /* What Ben's friends see on his Discord status goes through him; Ana's goes straight in. */
  const { musicPresence } = await import('../src/lib/music/presence.ts');
  assert.match(musicPresence('ben', Date.now()).join.url, /\/music\?ask=ben$/);
  assert.equal((await L.act(cfg, id, 'ana', { client: 'client-ana', type: 'status', state: 'ready', key: 'dz:1' })).status, 200);
  assert.match(musicPresence('ana', Date.now()).join.url, new RegExp(`/music/party/${id}$`));
  /* Now she shows it, Ben asking again is let straight in; once it's over he hears she's stopped. */
  assert.equal((await askToListen('ben', 'ana')).answer, 'yes');
  await L.act(cfg, id, 'ana', { type: 'end' });
  await assert.rejects(askToListen('ben', 'ana'), /stopped listening/);
});

/* ── The web player, in a browser that isn't there ─────────────────────── */

/** An <audio> as browsers have it: a jump takes `slow` ms to be heard, and playing one that's over starts it from the top. */
class FakeAudio extends EventTarget {
  #at = 0; #since = 0; #lands = 0; paused = true; playbackRate = 1; error = null; preload = ''; src_ = null; duration = NaN; readyState = 0;
  jumps = 0; restarts = 0;
  constructor(length, slow) { super(); this.length = length; this.slow = slow; }
  set src(v) { this.src_ = v; this.readyState = 0; this.duration = NaN; this.#at = 0; this.paused = true; }
  getAttribute() { return this.src_; }
  load() { setTimeout(() => { this.readyState = 4; this.duration = this.length; this.dispatchEvent(new Event('canplay')); }, this.slow); }
  settle() {
    const now = Date.now();
    const from = Math.max(this.#since, this.#lands);
    if (!this.paused && now > from) this.#at = Math.min(this.length, this.#at + (now - from) / 1000 * this.playbackRate);
    this.#since = now;
    if (this.#at >= this.length) this.paused = true;
  }
  get seeking() { return Date.now() < this.#lands; }
  get ended() { this.settle(); return this.readyState > 0 && this.#at >= this.length; }
  get currentTime() { this.settle(); return this.#at; }
  set currentTime(v) { this.settle(); this.#at = Math.min(v, this.length); this.#lands = Date.now() + this.slow; this.jumps++; }
  async play() { this.settle(); if (this.#at >= this.length) { this.#at = 0; this.restarts++; } this.paused = false; this.#since = Date.now(); }
  pause() { this.settle(); this.paused = true; }
}

async function evening({ length = 200, slow = 100, party, seconds, then = {} }) {
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_000_000 });
  const realNow = performance.now, realFetch = globalThis.fetch;
  performance.now = () => Date.now();
  const sent = [], asked = [];
  globalThis.document = Object.assign(new EventTarget(), { hidden: false });
  URL.createObjectURL = () => 'blob:ahead';
  URL.revokeObjectURL = () => {};
  globalThis.fetch = async (url, init) => { asked.push(url); if (init?.body) sent.push(JSON.parse(init.body)); return { ok: true, status: 200, blob: async () => ({}), json: async () => ({ now: Date.now() }) }; };
  const source = Object.assign(new EventTarget(), { close() {} });
  globalThis.EventSource = function EventSource() { return source; };
  const tell = (state) => source.dispatchEvent(Object.assign(new Event('state'), { data: JSON.stringify(state) }));
  const audio = new FakeAudio(length, slow);
  const pp = new PartyPlayer('party0001', 'client-ana', audio, { view() {}, chat() {}, react() {}, people() {}, ended() {}, problem() {} });
  const heard = [];
  try {
    await pp.start();
    let state = { id: 'party0001', host: 'ana', tracks: [tune(1)], index: 0, playing: true, position: 0, at: Date.now(), waiting: null, seq: 1, members: [], ...party };
    tell(state);
    for (let s = 0; s < seconds; s++) {
      if (then[s]) { state = { ...state, seq: state.seq + 1, ...then[s](Date.now()) }; tell(state); }
      for (let i = 0; i < 10; i++) { mock.timers.tick(100); await new Promise((ok) => setImmediate(ok)); }
      heard.push(audio.currentTime);
    }
    return { audio, heard, sent, asked, drift: audio.currentTime - (state.playing ? state.position + (Date.now() - state.at) / 1000 : state.position) };
  } finally { pp.stop(); mock.timers.reset(); performance.now = realNow; globalThis.fetch = realFetch; }
}

test('a song over a little before its listed end stays over', async () => {
  const { audio, sent } = await evening({ length: 190, party: { position: 180 }, seconds: 20 });
  assert.equal(audio.restarts, 0);
  assert.ok(audio.jumps <= 2, `${audio.jumps} jumps`);
  assert.equal(sent.find((b) => b.state === 'ready')?.duration, 190);
});

test('a slow connection jumps once or twice at most, then is left alone', async () => {
  const { audio, heard, drift } = await evening({ slow: 2600, party: { position: 40 }, seconds: 60 });
  assert.ok(audio.jumps <= 2, `${audio.jumps} jumps`);
  assert.ok(heard.every((at, i) => i === 0 || at >= heard[i - 1]), 'never goes back');
  assert.ok(Math.abs(drift) < 3, `${drift}s off`);
  assert.equal(audio.playbackRate, 1);
});

test('pausing and playing carries on from there, and a seek back is followed at once', async () => {
  const { audio, heard, drift } = await evening({ party: { position: 60 }, seconds: 30, then: {
    5: () => ({ playing: false, position: 65 }), 8: (now) => ({ playing: true, position: 65, at: now + 300 }), 20: (now) => ({ position: 10, at: now + 300 }) } });
  assert.ok(Math.abs(heard[8] - 65.7) < 0.3, `${heard[8]}`);
  assert.ok(heard.slice(9, 20).every((at) => at > 65));
  assert.ok(heard[21] > 10 && heard[21] < 13, `${heard[21]}`);
  assert.equal(audio.restarts, 0);
  assert.ok(Math.abs(drift) < 3, `${drift}s off`);
  assert.equal(audio.playbackRate, 1);
});

test('the next song is fetched before its turn, and plays from that copy', async () => {
  const { audio, asked } = await evening({ party: { tracks: [tune(1), tune(2)], position: 150 }, seconds: 30, then: { 20: (now) => ({ index: 1, position: 0, at: now + 700 }) } });
  assert.equal(asked.filter((u) => u.includes('key=dz%3A2')).length, 1);
  assert.equal(audio.src_, 'blob:ahead');
  assert.equal(audio.restarts, 0);
});

test('a background tab whose timers run late still starts about where the party is', async () => {
  const late = globalThis.setTimeout;
  const { heard } = await evening({ party: { tracks: [tune(1), tune(2)], position: 150 }, seconds: 16, then: { 10: (now) => {
    /* From here a timer comes a second after it was asked for. */
    const real = globalThis.setTimeout;
    globalThis.setTimeout = (fn, ms, ...rest) => real(fn, ms > 300 ? ms + 900 : ms, ...rest);
    return { index: 1, position: 0, at: now + 700 };
  } } }).finally(() => { globalThis.setTimeout = late; });
  /* Two seconds after the song was set, it's 1.3 seconds in. */
  assert.ok(Math.abs(heard[11] - 1.3) <= 1, `${heard[11]}`);
});

/* ── A song's kept copy ────────────────────────────────────────────────── */

test('a poor copy kept from before is fetched again once it has rested; failing that it still plays', async (t) => {
  const { mkdirSync, writeFileSync } = await import('node:fs');
  const dir = join(process.env.KIMONO_STATE_DIR, 'music', 'audio');
  mkdirSync(dir, { recursive: true });
  const poor = Buffer.alloc(60_000, 1), proper = Buffer.alloc(160_000, 2);
  const index = {};
  for (const [id, at] of [['rested', 1], ['busy', Date.now()], ['gone', 1]]) { writeFileSync(join(dir, `${id}.m4a`), poor); index[id] = { size: poor.length, mime: 'audio/mp4', at }; }
  writeFileSync(join(dir, 'index.json'), JSON.stringify(index));
  process.env.KIMONO_MUSIC_YOUTUBEJS = 'off';
  const online = globalThis.fetch;
  let fetched = 0;
  globalThis.fetch = async (url) => { fetched++; return String(url).endsWith('/gone') ? new Response('no', { status: 502 }) : new Response(proper, { headers: { 'content-length': String(proper.length), 'content-type': 'audio/mp4' } }); };
  t.after(() => { globalThis.fetch = online; delete process.env.KIMONO_MUSIC_YOUTUBEJS; });
  const { serveAudio } = await import('../src/lib/music/audio.ts');
  const cfg = { fetcher: { url: 'http://fetcher', key: 'k' } };
  const play = async (id) => Buffer.from(await new Response((await serveAudio(cfg, id, undefined, undefined, 10)).body).arrayBuffer());
  assert.ok((await play('rested')).equals(proper));
  assert.ok((await play('rested')).equals(proper));
  assert.equal(fetched, 1);
  assert.ok((await play('busy')).equals(poor));
  assert.equal(fetched, 1);
  assert.ok((await play('gone')).equals(poor));
});
