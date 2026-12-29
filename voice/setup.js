import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { constants, copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { name, root, installed } from './model.js';

const sha256 = 'c8676e5ff9ac2a85296e53ee0fd4d5fb1db6770e7a7647166eeafe349ade6834';
const temp = await mkdtemp(join(tmpdir(), 'alinbot-'));
try {
  console.log('Downloading the English Kroko speech model (55 MB)…');
  const response = await fetch('https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/' + name + '.tar.bz2');
  if (!response.ok) throw new Error('Model download failed, HTTP ' + response.status);
  const data = Buffer.from(await response.arrayBuffer());
  if (createHash('sha256').update(data).digest('hex') !== sha256) {
    throw new Error('Downloaded speech model failed its checksum');
  }
  const archive = join(temp, 'model.tar.bz2');
  await writeFile(archive, data);
  await mkdir(root, { recursive: true });
  execFileSync('tar', ['-xf', archive, '-C', root]);
  if (!installed()) throw new Error('Speech model is missing files');
  try {
    await copyFile('.env.example', '.env', constants.COPYFILE_EXCL);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
  console.log('Local speech model installed. Fill in .env before running npm start.');
} finally {
  await rm(temp, { recursive: true, force: true });
}
