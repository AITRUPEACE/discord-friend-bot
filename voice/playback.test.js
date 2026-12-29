import assert from 'node:assert/strict';
import { getEventListeners, once } from 'node:events';
import test from 'node:test';
import {
  AudioPlayerStatus, createAudioPlayer, NoSubscriberBehavior, VoiceConnectionStatus,
} from '@discordjs/voice';
import { Decoder, Encoder } from '@evan/opus';
import { playReply } from './playback.js';

function setup(subscribed = true) {
  const packets = [];
  const player = createAudioPlayer({
    behaviors: { noSubscriber: NoSubscriberBehavior.Stop, maxMissedFrames: 75 },
  });
  player.on('error', () => {});
  if (subscribed) player.subscribe({
    state: { status: VoiceConnectionStatus.Ready },
    dispatchAudio() {},
    setSpeaking() {},
    prepareAudioPacket(packet) {
      if (!packet.equals(Buffer.from([0xf8, 0xff, 0xfe]))) packets.push(packet);
    },
  });
  const cancel = new AbortController();
  function checkCleanup() {
    assert.equal(player.state.status, AudioPlayerStatus.Idle);
    assert.equal(player.listenerCount(AudioPlayerStatus.Playing), 0);
    assert.equal(player.listenerCount(AudioPlayerStatus.Idle), 0);
    assert.equal(player.listenerCount('error'), 1);
    assert.equal(getEventListeners(cancel.signal, 'abort').length, 0);
  }
  return { player, packets, cancel, checkCleanup };
}

test('Discord plays 20 ms Opus frames before the reply ends, including a padded tail', async () => {
  const { player, packets, cancel, checkCleanup } = setup();
  const pcm = Buffer.alloc(960 * 2 + 146);
  for (let i = 0; i < pcm.length; i += 2) pcm.writeInt16LE(20_000 * Math.sin(i / 15), i);
  const started = Promise.withResolvers();
  let starts = 0;
  async function* reply() {
    yield pcm.subarray(0, 111);
    yield pcm.subarray(111, 1101);
    await started.promise;
    yield pcm.subarray(1101);
    return 'good game';
  }
  const text = await playReply(player, reply(), cancel.signal, () => {
    starts++;
    started.resolve();
  });
  assert.equal(text, 'good game');
  assert.equal(starts, 1);
  assert.equal(packets.length, 3);
  const encoder = new Encoder({ channels: 1, sample_rate: 24_000, application: 'voip' });
  const decoder = new Decoder({ channels: 2, sample_rate: 48_000 });
  for (const [index, packet] of packets.entries()) {
    const frame = Buffer.alloc(960);
    pcm.copy(frame, 0, index * 960);
    assert.deepEqual(packet, Buffer.from(encoder.encode(frame)));
    assert.equal(decoder.decode(packet).byteLength, 3_840);
  }
  checkCleanup();
});

test('abort while buffering stops the player and closes the generator', async () => {
  const { player, cancel, checkCleanup } = setup();
  const started = Promise.withResolvers();
  const closed = Promise.withResolvers();
  async function* reply() {
    try {
      started.resolve();
      await once(cancel.signal, 'abort');
      yield Buffer.alloc(960);
    } finally {
      closed.resolve();
    }
  }
  const playing = playReply(player, reply(), cancel.signal, () => assert.fail());
  await started.promise;
  cancel.abort(new Error('turn timed out'));
  await assert.rejects(playing, /turn timed out/);
  await closed.promise;
  checkCleanup();
});

test('an idle player without a subscriber cannot report an unfinished reply as spoken', async () => {
  const { player, cancel, checkCleanup } = setup(false);
  async function* reply() {
    yield Buffer.alloc(960);
    await once(cancel.signal, 'abort');
    return 'not heard';
  }
  try {
    await assert.rejects(playReply(player, reply(), cancel.signal, () => {}), /Playback stopped/);
  } finally {
    cancel.abort();
  }
  checkCleanup();
});

test('provider errors are propagated and the player can be reused', async () => {
  const { player, cancel, checkCleanup } = setup();
  async function* reply() { throw new Error('TTS unavailable'); }
  await assert.rejects(playReply(player, reply(), cancel.signal, () => {}), /TTS unavailable/);
  checkCleanup();
});
