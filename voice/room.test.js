import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import { setImmediate as tick } from 'node:timers/promises';
import test from 'node:test';
import { AudioReceiveStream, VoiceConnectionStatus } from '@discordjs/voice';
import { ChannelType } from 'discord.js';
import { controller, command } from './controller.js';
import { installed } from './model.js';
import { VoiceRoom } from './room.js';
import { addressedQuestion } from './wake.js';

test('only accept direct addresses with a question in the same utterance', () => {
  for (const name of ['Alanbot', 'Alin bot', 'hey, Alan Bot', 'HEY ALLEN-BOT', 'Allan bott']) {
    assert.equal(addressedQuestion(name + ', what are you doing?'), 'what are you doing?');
  }
  for (const text of ['', 'Hey Alanbot.', 'Alanbot?!', 'Alan, why?', 'He asked Alanbot why',
    'Have you seen Alan Bot?', 'Alan bought a game', 'Alanbotany', 'Bot, why?', 'why?']) {
    assert.equal(addressedQuestion(text), null, text);
  }
});

function fixture() {
  const channel = {
    id: 'one', guild: { id: 'server' }, type: ChannelType.GuildVoice, joinable: true, speakable: true,
    members: new Map(['a', 'b', 'bot'].map(id => [id, { displayName: id, user: { bot: id === 'bot' } }])),
  };
  const connection = Object.assign(new EventEmitter(), {
    state: { status: VoiceConnectionStatus.Ready },
    subscribe() { return true; },
    receiver: {
      speaking: new EventEmitter(),
      subscribe(id, options) { return new AudioReceiveStream(options); },
    },
    destroy() { this.state.status = VoiceConnectionStatus.Destroyed; },
  });
  return { channel, connection };
}

async function setup(t, play = async (_player, _stream, _signal, first) => { first(); return 'ok'; }) {
  const { channel, connection } = fixture();
  const prompts = [];
  const worker = Object.assign(new EventEmitter(), {
    connected: true, sent: [], send(m) { this.sent.push(m); }, kill() { this.connected = false; },
  });
  const room = new VoiceRoom(channel, connection, messages => prompts.push(structuredClone(messages)), { worker, play });
  t.after(() => room.close('Test finished'));
  const started = room.start();
  worker.emit('message', { ready: true });
  await started;
  function start(user) { connection.receiver.speaking.emit('start', user); }
  async function say(user, text) {
    start(user);
    const { id, stream } = [...room.captures.values()].find(c => c.userId === user);
    stream.push(Buffer.from('mock audio'));
    stream.push(null);
    await once(stream, 'end');
    worker.emit('message', { id, question: addressedQuestion(text) });
    await tick();
  }
  return { room, worker, prompts, start, say };
}

test('ignore unknown users, bots, duplicate starts and background chatter', async t => {
  const { room, worker, start, say, prompts } = await setup(t);
  start('unknown');
  start('bot');
  start('a');
  start('a');
  assert.deepEqual(worker.sent, [{ type: 'start', id: 1 }]);
  await say('a', 'I was talking about Alanbot.');
  await say('b', 'Hello there.');
  assert.equal(room.captures.size, 0);
  assert.deepEqual(prompts, []);
});

test('one speaker wins, late recognition is ignored, and history stays with the speaker', async t => {
  const { room, worker, start, say, prompts } = await setup(t);
  start('b');
  await say('a', 'Alan bot, how are you?');
  worker.emit('message', { id: 1, question: 'stale' });
  start('b');
  assert.equal(room.captures.size, 0);
  room.quietUntil = 0;
  await say('b', 'hey Alanbot, where are we?');
  room.quietUntil = 0;
  await say('a', 'Alanbot, why?');
  assert.deepEqual(prompts.map(history => history.map(m => m.content)), [
    ['a: how are you?'], ['b: where are we?'], ['a: how are you?', 'ok', 'a: why?'],
  ]);
  room.forget('a');
  assert.equal(room.memory.has('a'), false);
  assert.equal(room.memory.has('b'), true);
});

test('leaving during a turn aborts the network, silences the room and releases subscriptions', async t => {
  let cancel;
  const { room, start, say, worker } = await setup(t, async (_p, _g, signal) => {
    cancel = signal;
    await once(signal, 'abort');
  });
  await say('a', 'Alanbot, are you listening?');
  start('b');
  assert.equal(room.captures.size, 0);
  room.close('Left');
  await tick();
  assert.ok(cancel.aborted && !worker.connected);
  assert.equal(room.connection.receiver.speaking.listenerCount('start'), 0);
  assert.equal(room.memory.size, 0);
});

test('only control your room, never relocate a live listener, leave when empty', async () => {
  assert.deepEqual(command.toJSON().options.map(o => o.name), ['join', 'leave', 'status']);
  const { channel } = fixture();
  const room = { channel, start() {}, close() { this.closed = true; }, forget() {} };
  let opens = 0;
  const voice = controller(null, () => { opens++; return room; });
  await voice.run('join', null);
  await voice.run('join', { ...channel, speakable: false });
  assert.equal(opens, 0);
  await voice.run('join', channel);
  await voice.run('join', channel);
  await voice.run('leave', { ...channel, id: 'elsewhere' });
  assert.equal(opens, 1);
  assert.ok(!room.closed);
  channel.members.delete('a');
  channel.members.delete('b');
  voice.voiceChange({ channelId: 'one' }, { id: 'b', guild: channel.guild, channelId: null }, 'bot');
  assert.ok(room.closed);
});

test('real local decoder can join, hear silence and leave twice', { skip: !installed(), timeout: 15000 }, async () => {
  for (let i = 0; i < 2; i++) {
    const { channel, connection } = fixture();
    const room = new VoiceRoom(channel, connection, () => assert.fail('silence triggered a reply'));
    try {
      await room.start();
      connection.receiver.speaking.emit('start', 'a');
      const { stream } = room.captures.get(1);
      stream.push(Buffer.from([0xd8, 0xff, 0xfe])); // 20 ms of mono Opus silence
      const [result] = await once(room.worker, 'message');
      assert.deepEqual(result, { id: 1, question: null });
      assert.equal(room.captures.size, 0);
    } finally {
      const exited = once(room.worker, 'exit');
      room.close('Test finished');
      await exited;
    }
  }
});
