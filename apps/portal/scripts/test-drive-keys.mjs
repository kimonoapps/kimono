import { registerHooks } from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.KIMONO_DRIVE_KEYS_DIR = mkdtempSync(join(tmpdir(), 'kimono-drive-keys-'));
const keys = await import('../src/lib/drive/keys.ts');

test('a key works until it is revoked, and stands for one folder', () => {
  const { key, token } = keys.mintKey('Akram', 'Diary on the usb stick', 'folder-1');
  assert.ok(token.startsWith('kd_'));
  assert.equal(key.folder, 'folder-1');
  const seen = keys.verifyKey(token);
  assert.equal(seen.username, 'akram');
  assert.equal(seen.folder, 'folder-1');
  keys.revokeKey('akram', key.id);
  assert.equal(keys.verifyKey(token), null);
});

test('anything that is not one of your live keys verifies as nothing', () => {
  const { token } = keys.mintKey('akram', 'Backups', 'folder-2');
  assert.equal(keys.verifyKey('kd_not-a-real-key'), null);
  assert.equal(keys.verifyKey(token.slice(3)), null, 'the prefix is part of the key');
  assert.equal(keys.verifyKey('kd_' + 'x'.repeat(200)), null, 'an overlong key is refused before any lookup');
});

test('a key is only its owner’s to rename or revoke', () => {
  const { key } = keys.mintKey('akram', 'Diary', 'folder-3');
  assert.throws(() => keys.renameKey('mina', key.id, 'Mine now'), (e) => e.status === 404);
  assert.throws(() => keys.revokeKey('mina', key.id), (e) => e.status === 404);
  keys.renameKey('akram', key.id, 'Diary on the stick');
  assert.equal(keys.listKeys('akram').find((k) => k.id === key.id).name, 'Diary on the stick');
});

test('a key needs a name, so there is something to recognise later', () => {
  assert.throws(() => keys.mintKey('akram', '   ', 'folder-4'), /Give the key a name/);
});

test('only the hash is kept: the key itself is not in the database', () => {
  const { token } = keys.mintKey('akram', 'Diary', 'folder-5');
  const dir = process.env.KIMONO_DRIVE_KEYS_DIR;
  const stored = readdirSync(dir).map((f) => readFileSync(join(dir, f)).toString('latin1')).join('');
  assert.ok(!stored.includes(token), 'the plain key must never reach the disk');
  assert.ok(keys.verifyKey(token), 'and it still verifies by its hash');
});

test('listing shows live keys only, newest work included', () => {
  const mine = keys.mintKey('ren', 'One', 'folder-6');
  keys.mintKey('ren', 'Two', 'folder-7');
  assert.deepEqual(keys.listKeys('ren').map((k) => k.name), ['One', 'Two']);
  keys.revokeKey('ren', mine.key.id);
  assert.deepEqual(keys.listKeys('ren').map((k) => k.name), ['Two']);
  assert.deepEqual(keys.listKeys('nobody'), []);
});

test('streaming uploads authenticate a live key without proxy headers, other routes refuse it', async () => {
  const { key, token } = keys.mintKey('sam', 'Backups', 'backup-folder');
  // Use a real Drive key and database with a request outside Next's proxy.
  const stubs = new Map([
    ['next/headers', `export const headers = async () => new Headers({ authorization: 'Bearer ${token}' });`],
    ['./account', 'export const unreachable = null;'],
    ['./app-tokens', 'export const verifyAppToken = async () => null;'],
    ['./attempts', 'export const tooManyGuesses = () => false;'],
    ['./directory', 'export const readStanding = async () => ({ active: true });'],
    ['./kimono-read', 'export const TOKEN_PREFIX = "reader_", verifyDeviceToken = () => null;'],
    ['./route-mark', 'export const ROUTE_HEADER = "route", ROUTE_KEY_HEADER = "mark", routeKey = () => "internal";'],
    ['./session-epochs', 'export const signedOutBefore = async () => 0;'],
  ]);
  const hooks = registerHooks({
    resolve(name, context, next) {
      if (context.parentURL?.endsWith('/api-v1.ts') && stubs.has(name)) {
        return { shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent(stubs.get(name)) };
      }
      return next(name, context);
    },
  });
  try {
    const { apiUser, driveUploadUser } = await import('../src/lib/api-v1.ts');
    assert.equal(await apiUser(), null);
    const user = await driveUploadUser();
    assert.equal(user.username, 'sam');
    assert.deepEqual(user.key, { id: key.id, folder: 'backup-folder' });
    keys.revokeKey('sam', key.id);
    assert.equal(await driveUploadUser(), null);
  } finally {
    hooks.deregister();
  }
});
