// One worker per active room. The native recognizer runs off the Discord event
// loop. Each utterance gets its own decoder and streaming recognition state.
import { Decoder } from '@evan/opus';
import sherpa from 'sherpa-onnx-node';
import { modelConfig } from './model.js';
import { addressedQuestion } from './wake.js';

const recognizer = new sherpa.OnlineRecognizer({
  modelConfig,
  featConfig: { sampleRate: 16000, featureDim: 80 },
  decodingMethod: 'modified_beam_search',
  maxActivePaths: 8,
});
const streams = new Map();
// Flush the model's lookahead with zero samples, without waiting in real time.
const tail = { samples: new Float32Array(32000), sampleRate: 16000 };

process.on('disconnect', () => process.exit());
process.on('message', ({ id, type, packet }) => {
  if (type === 'drop') return streams.delete(id);
  try {
    if (type === 'start') {
      const stream = recognizer.createStream();
      streams.set(id, { stream, decoder: new Decoder({ sample_rate: 16000, channels: 1 }) });
      return;
    }
    const current = streams.get(id);
    if (!current) return;
    const { stream, decoder } = current;
    if (type === 'packet') {
      const pcm = decoder.decode(packet);
      const samples = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.byteLength / 2);
      stream.acceptWaveform({ samples: Float32Array.from(samples, n => n / 32768), sampleRate: 16000 });
    } else {
      streams.delete(id);
      stream.acceptWaveform(tail);
      stream.inputFinished();
    }
    while (recognizer.isReady(stream)) recognizer.decode(stream);
    if (type === 'end') {
      const question = addressedQuestion(recognizer.getResult(stream).text);
      process.send({ id, question });
    }
  } catch {
    streams.delete(id);
    process.send({ id, failed: true });
  }
});
process.send({ ready: true });
