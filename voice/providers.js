import { on, once } from 'node:events';
import OpenAI from 'openai';
import WebSocket from 'ws';

const instructions = 'You are speaking live in Discord. Answer in one short, natural sentence, ' +
  'ideally under 20 words. Speak only your reply. No speaker labels, markup, links or stage directions.';

// Keep the last unfinished word until the next token arrives. ElevenLabs can
// start speaking at the first chunk threshold while the model is still writing.
async function sendWords(stream, send, signal) {
  let text = '';
  let sent = 0;
  for await (const event of stream) {
    signal.throwIfAborted();
    const choice = event.choices[0];
    text += (choice?.delta?.content ?? '').replace(/\s/g, ' ');
    if (text.length > 240 || choice?.finish_reason === 'length') {
      text = text.slice(0, 240).replace(/\S+$/, '');
      break;
    }
    const end = text.lastIndexOf(' ') + 1;
    if (end > sent) {
      send({ text: text.slice(sent, end), try_trigger_generation: true });
      sent = end;
    }
  }
  signal.throwIfAborted();
  if (!text.trim()) throw new Error('Empty model reply');
  const tail = text.slice(sent).trim();
  if (tail) send({ text: tail + ' ', flush: true });
  send({ text: '' }); // End of sequence also flushes trailing whitespace.
  return text.trim();
}

export function createProvider(
  { openaiKey, model = 'gpt-5.4-mini', elevenKey, voiceId, persona },
  { client = new OpenAI({ apiKey: openaiKey, maxRetries: 0 }), Socket = WebSocket } = {},
) {
  const url = `wss://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}/stream-input` +
    '?model_id=eleven_flash_v2_5&output_format=pcm_24000';

  // The caller owns the turn deadline. Returning early also cancels both requests.
  return async function* reply(messages, cancel) {
    cancel.throwIfAborted();
    const stop = new AbortController();
    const signal = AbortSignal.any([cancel, stop.signal]);
    const socket = new Socket(url, { headers: { 'xi-api-key': elevenKey } });
    // ws also emits an error if terminate() interrupts the opening handshake.
    socket.on('error', () => stop.abort(new Error('ElevenLabs connection failed')));
    signal.addEventListener('abort', () => socket.terminate(), { once: true });
    const incoming = on(socket, 'message', { signal, close: ['close'] });
    const send = body => socket.send(JSON.stringify(body));

    // Overlap the TTS handshake with time to first token.
    const spoken = Promise.all([
      once(socket, 'open', { signal }).then(() => send({
        text: ' ', generation_config: { chunk_length_schedule: [50, 90, 140, 200] },
      })),
      client.chat.completions.create({
        model, stream: true, store: false, max_completion_tokens: 64,
        ...(model === 'gpt-5.4-mini' && { reasoning_effort: 'none' }),
        messages: [{ role: 'system', content: `${persona}\n${instructions}` }, ...messages],
      }, { signal }),
    ]).then(([, stream]) => sendWords(stream, send, signal))
      .catch(error => {
        const status = Number.isInteger(error.status) ? ` (HTTP ${error.status})` : '';
        stop.abort(new Error('Voice reply generation failed' + status));
      });

    let bytes = 0;
    try {
      for await (const [data] of incoming) {
        signal.throwIfAborted();
        let event;
        try { event = JSON.parse(data.toString()); }
        catch { throw new Error('Malformed ElevenLabs response'); }
        if (event.error || event.message) throw new Error('ElevenLabs rejected voice request');
        if (event.audio) {
          const pcm = Buffer.from(event.audio, 'base64');
          bytes += pcm.length;
          if (bytes > 24_000 * 2 * 20) throw new Error('Voice reply exceeded 20 seconds');
          yield pcm;
        }
        if (event.isFinal || event.is_final) {
          if (!bytes) throw new Error('Empty ElevenLabs audio');
          const text = await spoken;
          signal.throwIfAborted();
          return text;
        }
      }
      throw new Error('ElevenLabs closed mid-reply');
    } catch (error) {
      signal.throwIfAborted();
      throw error;
    } finally {
      stop.abort();
    }
  };
}
