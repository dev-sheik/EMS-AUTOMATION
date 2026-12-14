import fs from 'fs';
import path from 'path';

const dataDir = path.resolve(__dirname, '../test-data');

export function readJson<T>(file: string): T {
  return JSON.parse(fs.readFileSync(path.join(dataDir, file), 'utf-8')) as T;
}

/** Minimal CSV reader (header row + comma separated, no quoted commas). */
export function readCsv(file: string): Record<string, string>[] {
  const [header, ...rows] = fs
    .readFileSync(path.join(dataDir, file), 'utf-8')
    .split(/\r?\n/)
    .filter(Boolean);
  const keys = header.split(',').map((k) => k.trim());
  return rows.map((r) => {
    const cols = r.split(',');
    return Object.fromEntries(keys.map((k, i) => [k, (cols[i] ?? '').trim()]));
  });
}
