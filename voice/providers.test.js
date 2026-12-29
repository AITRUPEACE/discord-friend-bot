import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { createProvider } from './providers.js';

const messages = [{ role: 'user', content: 'Cris: how was the game?' }];
const token = content => ({ choices: [{ delta: { content } }] });
const audio = { audio: Buffer.from([0, 1, 2, 3]).toString('base64') };

function setup(generate, respond, open = true) {
  const cancel = new AbortController();
  const state = { sent: [], cancel };
  class Socket extends EventEmitter {
    constructor(url, options) {
      super();
      Object.assign(state, { url, options });
      if (open) queueMicrotask(() => this.emit('open'));
    }
    send(data) {
      const message = JSON.parse(data);
      state.sent.push(message);
      respond?.(message, this);
    }
    receive(message) { this.emit('message', Buffer.from(JSON.stringify(message))); }
    terminate() { state.closed = true; }
  }
  const create = async (request, { signal }) => {
    Object.assign(state, { request, signal });
    return generate();
  };
  const reply = createProvider({ elevenKey: 'test-key', voiceId: 'voice', persona: 'Alin' },
    { client: { chat: { completions: { create } } }, Socket });
  state.output = reply(messages, cancel.signal);
  return state;
}

test('audio starts before generation finishes and history contains the exact reply', async () => {
  const next = Promise.withResolvers();
  const state = setup(async function* () {
    yield token('I clearly carried the entire team through that game, obvi');
    await next.promise;
    yield token('ously.');
  }, ({ text }, socket) => {
    if (text.startsWith('I ')) socket.receive(audio);
    if (!text) {
      socket.receive(audio);
      socket.receive({ isFinal: true });
    }
  });
  const { output } = state;
  assert.deepEqual(await output.next(), { value: Buffer.from([0, 1, 2, 3]), done: false });
  assert.match(state.url, /voice\/stream-input\?model_id=eleven_flash_v2_5&output_format=pcm_24000/);
  assert.ok(!state.url.includes('test-key'));
  assert.equal(state.options.headers['xi-api-key'], 'test-key');
  assert.equal(state.request.stream, true);
  assert.equal(state.request.reasoning_effort, 'none');
  assert.deepEqual(state.request.messages.slice(1), messages);
  assert.equal(state.sent[1].text, 'I clearly carried the entire team through that game, ');
  next.resolve();
  assert.equal((await output.next()).value.length, 4);
  assert.deepEqual(await output.next(), {
    done: true, value: 'I clearly carried the entire team through that game, obviously.',
  });
  assert.deepEqual(state.sent.slice(-2), [{ text: 'obviously. ', flush: true }, { text: '' }]);
  assert.ok(state.closed);
});

test('leaving during handshake aborts both providers', async () => {
  const state = setup(async function* () {}, null, false);
  const pending = state.output.next();
  assert.ok(state.request, 'OpenAI request should start before socket opens');
  state.cancel.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.ok(state.closed && state.signal.aborted);
});

test('ending playback early cancels generation and closes the socket', async () => {
  const state = setup(async function* () { yield token('yep'); },
    ({ flush }, socket) => { if (flush) socket.receive(audio); });
  await state.output.next();
  await state.output.return();
  assert.ok(state.closed && state.signal.aborted);
});

test('leaving with audio buffered immediately closes the socket', async () => {
  const state = setup(async function* () { yield token('yep'); },
    ({ flush }, socket) => { if (flush) socket.receive(audio); });
  await state.output.next();
  state.cancel.abort();
  assert.ok(state.closed && state.signal.aborted);
  await assert.rejects(state.output.next(), { name: 'AbortError' });
});

test('speech is capped at the last complete word before 240 characters', async () => {
  const words = 'short '.repeat(39);
  const state = setup(async function* () {
    yield token(words);
    yield token('unfinished');
  }, ({ text }, socket) => { if (!text) socket.receive({ ...audio, is_final: true }); });
  await state.output.next();
  assert.deepEqual(await state.output.next(), { value: words.trim(), done: true });
  assert.equal(state.sent.slice(1).map(item => item.text).join(''), words);
});

test('socket failures cancel generation without exposing provider messages', async () => {
  const state = setup(async function* () { yield token('yep'); },
    ({ flush }, socket) => { if (flush) socket.emit('error', new Error('sensitive')); });
  await assert.rejects(state.output.next(), /^Error: ElevenLabs connection failed$/);
  assert.ok(state.closed && state.signal.aborted);
});

test('model failure tears down a waiting voice socket without echoing provider errors', async () => {
  const state = setup(async function* () { throw new Error('sensitive'); });
  await assert.rejects(state.output.next(), /^Error: Voice reply generation failed$/);
  assert.ok(state.closed);
});

test('unexpected disconnect never marks a partial reply complete', async () => {
  const state = setup(async function* () { yield token('yep'); },
    ({ text }, socket) => { if (!text) socket.emit('close'); });
  await assert.rejects(state.output.next(), /closed mid-reply/);
  assert.ok(state.closed && state.signal.aborted);
});
