import { readFileSync } from 'node:fs';

export interface ImageInfo {
  format: 'png' | 'jpeg';
  width: number;
  height: number;
  /** PNGのみ意味を持つ。アルファチャンネルを持つ(ストアが受け付けない)か */
  hasAlpha: boolean;
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** PNG/JPEG のヘッダだけを読んでサイズ等を返す。依存を増やさないための最小実装。 */
export function parseImageInfo(buf: Buffer): ImageInfo {
  if (buf.length >= 26 && buf.subarray(0, 8).equals(PNG_SIGNATURE)) {
    const colorType = buf[25];
    // 4: グレースケール+アルファ / 6: RGBA。tRNS チャンクによる透過は無視する。
    return { format: 'png', width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), hasAlpha: colorType === 4 || colorType === 6 };
  }
  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < buf.length) {
      if (buf[offset] !== 0xff) {
        offset++;
        continue;
      }
      const marker = buf[offset + 1];
      if (marker === 0xff) {
        offset++;
        continue;
      }
      // SOF0〜SOF15 (DHT=C4, JPG=C8, DAC=CC を除く) にサイズが入っている
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return { format: 'jpeg', height: buf.readUInt16BE(offset + 5), width: buf.readUInt16BE(offset + 7), hasAlpha: false };
      }
      // SOI/EOI/RSTn/TEM など長さを持たないマーカー
      if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        offset += 2;
        continue;
      }
      offset += 2 + buf.readUInt16BE(offset + 2);
    }
    throw new Error('JPEGのサイズ情報(SOFマーカー)が見つかりません');
  }
  throw new Error('PNG/JPEG として認識できないファイルです');
}

export function readImageInfo(path: string): ImageInfo {
  return parseImageInfo(readFileSync(path));
}
