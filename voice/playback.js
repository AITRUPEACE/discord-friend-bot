import { Readable } from 'node:stream';
import { AudioPlayerStatus, createAudioResource, StreamType } from '@discordjs/voice';
import { Encoder } from '@evan/opus';

export async function playReply(player, generator, signal, onFirst) {
  let spoken;
  async function* packets() {
    const encoder = new Encoder({ channels: 1, sample_rate: 24_000, application: 'voip' });
    const frame = Buffer.alloc(960); // 20 ms of signed 16-bit mono PCM at 24 kHz
    let used = 0;
    while (true) {
      const { done, value } = await generator.next();
      signal.throwIfAborted();
      if (done) {
        if (used) yield Buffer.from(encoder.encode(frame.fill(0, used)));
        spoken = value;
        return;
      }
      // A WebSocket chunk can split even a single PCM sample.
      for (let offset = 0; offset < value.length;) {
        const copied = value.copy(frame, used, offset);
        offset += copied;
        used += copied;
        if (used === frame.length) {
          yield Buffer.from(encoder.encode(frame));
          used = 0;
        }
      }
    }
  }

  const stream = Readable.from(packets(), { objectMode: true });
  const resource = createAudioResource(stream, { inputType: StreamType.Opus });
  const { promise, resolve, reject } = Promise.withResolvers();
  const abort = () => reject(signal.reason);
  const first = () => onFirst();
  try {
    signal.throwIfAborted();
    player.once(AudioPlayerStatus.Playing, first);
    player.once(AudioPlayerStatus.Idle, resolve);
    player.once('error', reject);
    signal.addEventListener('abort', abort, { once: true });
    player.play(resource);
    await promise;
    signal.throwIfAborted();
    if (!stream.readableEnded || !resource.playbackDuration || !spoken) {
      throw new Error('Playback stopped before the reply finished');
    }
    return spoken;
  } finally {
    signal.removeEventListener('abort', abort);
    player.off(AudioPlayerStatus.Playing, first);
    player.off(AudioPlayerStatus.Idle, resolve);
    player.off('error', reject);
    if (player.state.resource === resource) player.stop(true);
    stream.destroy();
    // The owner aborts the turn on failure. Don't wait for a pending network
    // read to settle before reporting an early Idle to it.
    void generator.return().catch(() => {});
  }
}
