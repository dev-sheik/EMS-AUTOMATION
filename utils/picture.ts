import { deflateSync } from 'node:zlib';

/** A picture file as Playwright's setInputFiles takes it. */
export interface PictureFile {
  name: string;
  mimeType: string;
  buffer: Buffer;
}

const crc32 = (data: Buffer): number => {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
};

const chunk = (type: string, data: Buffer): Buffer => {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
};

/** A PNG of the given size whose pixels come from `colour(x, y)` as [red, green, blue]. */
function png(width: number, height: number, colour: (x: number, y: number) => readonly [number, number, number]): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2], 8); // 8 bits a channel, true colour
  const rows = Buffer.alloc(height * (1 + width * 3)); // each row starts with its filter byte, 0 for none
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) rows.set(colour(x, y), y * (1 + width * 3) + 1 + x * 3);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** A picture in one colour. */
export const plainPicture = (name: string, width: number, height: number, colour: readonly [number, number, number]): PictureFile => ({
  name,
  mimeType: 'image/png',
  buffer: png(width, height, () => colour),
});

/** A picture as detailed as a photo from a phone: nothing in it repeats, so the file stays about 3 bytes a pixel. */
export function photoLikePicture(name: string, width: number, height: number): PictureFile {
  // Numbers that look random but are the same on every run (xorshift).
  let seed = 20221;
  const next = (): number => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return seed & 0xff;
  };
  return { name, mimeType: 'image/png', buffer: png(width, height, () => [next(), next(), next()]) };
}

/** A text file given the name and type of a picture. */
export const brokenPicture = (name: string): PictureFile => ({ name, mimeType: 'image/png', buffer: Buffer.from('this is not a picture') });

/** A plain text file. */
export const textFile = (name: string): PictureFile => ({ name, mimeType: 'text/plain', buffer: Buffer.from('this is not a picture') });

/** The picture inside a data URL ("data:image/png;base64,..."), as a file to upload again. */
export function pictureOfDataUrl(name: string, url: string): PictureFile {
  const [, mimeType, base64] = /^data:([^;]+);base64,(.+)$/.exec(url) ?? [];
  if (!mimeType || !base64) throw new Error(`not a picture: ${url.slice(0, 40)}`);
  return { name, mimeType, buffer: Buffer.from(base64, 'base64') };
}
