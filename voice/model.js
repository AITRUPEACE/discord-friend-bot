import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';

export const name = 'sherpa-onnx-streaming-zipformer-en-kroko-2025-08-06';
export const root = fileURLToPath(new URL('../models/', import.meta.url));
const file = part => join(root, name, part);
export const modelConfig = {
  transducer: { encoder: file('encoder.onnx'), decoder: file('decoder.onnx'), joiner: file('joiner.onnx') },
  tokens: file('tokens.txt'),
  numThreads: 1,
};
export const installed = () => [modelConfig.tokens, ...Object.values(modelConfig.transducer)].every(p => existsSync(p));
