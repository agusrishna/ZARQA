import assert from 'node:assert/strict';
import test from 'node:test';
import { InvalidSessionRequest, isSameOriginMutation, readSessionIdToken } from '../lib/auth/sessionRequest';

const endpoint = 'https://zarqa.example/api/session';

function request(body: string, origin = 'https://zarqa.example', contentType = 'application/json') {
  return new Request(endpoint, { method: 'POST', headers: { origin, 'content-type': contentType }, body });
}

test('session mutations accept only the exact request origin', () => {
  assert.equal(isSameOriginMutation(request('{}')), true);
  assert.equal(isSameOriginMutation(request('{}', 'https://attacker.example')), false);
  assert.equal(isSameOriginMutation(request('{}', 'null')), false);
  assert.equal(isSameOriginMutation(new Request(endpoint, { method: 'DELETE' })), false);
});

test('session request accepts a bounded JSON id token', async () => {
  assert.equal(await readSessionIdToken(request('{"idToken":"valid-token"}', undefined, 'application/json; charset=utf-8')), 'valid-token');
});

test('session request rejects malformed or oversized bodies', async () => {
  await assert.rejects(readSessionIdToken(request('{')), (error: unknown) => error instanceof InvalidSessionRequest && error.status === 400);
  await assert.rejects(readSessionIdToken(request('{"idToken":123}')), (error: unknown) => error instanceof InvalidSessionRequest && error.status === 400);
  await assert.rejects(readSessionIdToken(request('{"idToken":"valid"}', undefined, 'text/plain')), (error: unknown) => error instanceof InvalidSessionRequest && error.status === 415);
  await assert.rejects(readSessionIdToken(request(JSON.stringify({ idToken: 'x'.repeat(8200) }))), (error: unknown) => error instanceof InvalidSessionRequest && error.status === 413);
});
