import { once } from 'node:events';
import { fork } from 'node:child_process';
import {
  createAudioPlayer, EndBehaviorType, entersState, NoSubscriberBehavior, VoiceConnectionStatus,
} from '@discordjs/voice';
import { playReply } from './playback.js';

const silence = Buffer.from([0xf8, 0xff, 0xfe]);
const endpointMs = 400;
const maxSpeakers = 6;
const maxSpeechMs = 15_000;
const memoryMs = 90_000;

export class VoiceRoom {
  constructor(channel, connection, reply, {
    // Isolate native model teardown across repeated joins.
    worker = fork(new URL('./recognizer.js', import.meta.url), { serialization: 'advanced', execArgv: [] }),
    player = createAudioPlayer({ behaviors: { maxMissedFrames: 75, noSubscriber: NoSubscriberBehavior.Stop } }),
    play = playReply,
  } = {}) {
    this.channel = channel;
    this.connection = connection;
    this.reply = reply;
    this.worker = worker;
    this.player = player;
    this.play = play;
    this.captures = new Map();
    this.memory = new Map();
    this.sequence = 0;
    this.quietUntil = 0;
    this.lifetime = new AbortController();
    this.onSpeech = userId => this.capture(userId);
    worker.on('error', () => this.close('Speech worker failed'));
    worker.on('exit', () => this.close('Speech worker exited'));
    connection.on('error', () => this.close('Voice connection error'));
    connection.on(VoiceConnectionStatus.Disconnected, () => this.close('Disconnected'));
    connection.on(VoiceConnectionStatus.Destroyed, () => this.close('Connection closed'));
    player.on('error', () => console.warn('Voice playback failed'));
  }

  get closed() { return this.lifetime.signal.aborted; }

  async start() {
    const signal = AbortSignal.any([this.lifetime.signal, AbortSignal.timeout(20_000)]);
    try {
      const [[message]] = await Promise.all([
        once(this.worker, 'message', { signal }),
        entersState(this.connection, VoiceConnectionStatus.Ready, signal),
      ]);
      signal.throwIfAborted();
      if (!message.ready || !this.connection.subscribe(this.player)) throw new Error('Voice startup failed');
      this.worker.on('message', result => this.result(result));
      this.connection.receiver.speaking.on('start', this.onSpeech);
    } catch (error) {
      this.close('Could not start voice');
      throw error;
    }
  }

  // Subscribe synchronously so the first packet of "Alanbot" isn't lost.
  capture(userId) {
    if (this.closed || this.turn || Date.now() < this.quietUntil ||
        this.captures.size >= maxSpeakers) return;
    for (const c of this.captures.values()) {
      if (c.userId === userId && !c.stream.readableEnded) return;
    }
    const member = this.channel.members.get(userId);
    if (!member || member.user.bot) return;

    const id = ++this.sequence;
    const stream = this.connection.receiver.subscribe(userId, {
      end: { behavior: EndBehaviorType.AfterSilence, duration: endpointMs },
    });
    const capture = { id, userId, stream };
    this.captures.set(id, capture);
    this.worker.send({ type: 'start', id });
    capture.timer = setTimeout(() => this.drop(capture), maxSpeechMs);
    stream.on('data', packet => {
      if (!packet.equals(silence)) capture.last = Date.now();
      this.worker.send({ type: 'packet', id, packet });
    });
    stream.once('error', () => {
      console.warn('Discord audio receive failed');
      this.drop(capture);
    });
    stream.once('end', () => {
      if (!capture.last) return this.drop(capture);
      this.worker.send({ type: 'end', id });
    });
  }

  drop(capture) {
    if (!this.captures.delete(capture.id)) return;
    clearTimeout(capture.timer);
    capture.stream.destroy();
    if (!this.closed && this.worker.connected) this.worker.send({ type: 'drop', id: capture.id });
  }

  async result({ id, question, failed }) {
    const capture = this.captures.get(id);
    if (!capture) return;
    this.drop(capture);
    if (failed) console.warn('Could not decode a voice turn');
    if (!question || this.closed || this.turn || Date.now() - capture.last > 2500) return;
    const { userId, last } = capture;
    const member = this.channel.members.get(userId);
    if (!member || member.user.bot || this.connection.state.status !== VoiceConnectionStatus.Ready) return;

    // First addressed speaker wins. Discard other partial turns, including mic
    // bleed, instead of playing a queue of stale answers over the conversation.
    for (const other of this.captures.values()) this.drop(other);
    const controller = new AbortController();
    this.turn = { userId, controller };
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(25_000)]);
    const deadline = setTimeout(() => controller.abort(), 7000);
    const previous = this.memory.get(userId);
    const messages = previous?.messages.slice() ?? [];
    messages.push({ role: 'user', content: member.displayName + ': ' + question });
    const recognitionMs = Date.now() - last;
    try {
      const answer = await this.play(this.player, this.reply(messages, signal), signal, () => {
        clearTimeout(deadline);
        this.lastLatency = Date.now() - last;
        console.log('Voice timing (ms)', { recognitionMs, firstPlaybackMs: this.lastLatency });
      });
      signal.throwIfAborted();
      messages.push({ role: 'assistant', content: answer });
      clearTimeout(previous?.timer);
      const timer = setTimeout(() => this.memory.delete(userId), memoryMs);
      this.memory.set(userId, { messages: messages.slice(-6), timer });
    } catch (error) {
      // Discord wraps stream errors. Only print known categories, never API
      // messages, prompts, user IDs or headers.
      const failure = /ElevenLabs/.test(error.message) ? 'ElevenLabs voice request failed' :
        /Voice reply generation/.test(error.message) ? 'OpenAI reply failed' : 'Voice reply failed';
      if (!this.closed) console.warn(signal.aborted ? 'Voice turn cancelled or timed out' : failure);
    } finally {
      clearTimeout(deadline);
      controller.abort();
      this.turn = null;
      this.quietUntil = Date.now() + 300;
    }
  }

  forget(userId) {
    for (const c of this.captures.values()) if (c.userId === userId) this.drop(c);
    if (this.turn?.userId === userId) this.turn.controller.abort();
    clearTimeout(this.memory.get(userId)?.timer);
    this.memory.delete(userId);
  }

  close(reason) {
    if (this.closed) return;
    this.lifetime.abort();
    console.log('Voice session ended.', reason);
    this.connection.receiver.speaking.off('start', this.onSpeech);
    this.turn?.controller.abort();
    for (const capture of this.captures.values()) this.drop(capture);
    for (const id of this.memory.keys()) this.forget(id);
    this.player.stop(true);
    this.worker.kill();
    if (this.connection.state.status !== VoiceConnectionStatus.Destroyed) this.connection.destroy();
  }
}
