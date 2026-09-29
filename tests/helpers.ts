import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

/** ヘッダだけの最小PNG(parseImageInfo はIHDRしか読まない) */
export function fakePng(width: number, height: number, colorType = 2): Buffer {
  const buf = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  buf.writeUInt32BE(13, 8);
  buf.write('IHDR', 12, 'ascii');
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  buf[24] = 8;
  buf[25] = colorType;
  return buf;
}

/** SOI + SOF0 だけの最小JPEG */
export function fakeJpeg(width: number, height: number): Buffer {
  const buf = Buffer.alloc(21);
  buf.set([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08], 0);
  buf.writeUInt16BE(height, 7);
  buf.writeUInt16BE(width, 9);
  return buf;
}

export function makeTempDir(): string {
  return mkdtempSync(join(tmpdir(), 'ch-uploader-test-'));
}

export function writeFile(root: string, rel: string, data: Buffer | string): void {
  const p = join(root, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, data);
}
