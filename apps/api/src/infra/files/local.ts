import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import type { FileStorage } from './storage';

/**
 * File su disco locale: pensato per l'installazione PocketBase su una singola
 * VPS (stesso disco, incluso nei backup cifrati giornalieri).
 */
export class LocalFileStorage implements FileStorage {
  private readonly root: string;
  constructor(root: string) {
    this.root = resolve(root);
  }
  private path(key: string): string {
    const p = resolve(join(this.root, key));
    if (!p.startsWith(this.root + '/')) throw new Error('Percorso file non valido');
    return p;
  }
  async put(key: string, bytes: Uint8Array, mime: string) {
    const p = this.path(key);
    await mkdir(dirname(p), { recursive: true });
    await writeFile(p, bytes);
    await writeFile(`${p}.mime`, mime);
  }
  async get(key: string) {
    try {
      const p = this.path(key);
      return { bytes: new Uint8Array(await readFile(p)), mime: (await readFile(`${p}.mime`, 'utf8')).trim() };
    } catch {
      return null;
    }
  }
  async delete(key: string) {
    const p = this.path(key);
    await rm(p, { force: true });
    await rm(`${p}.mime`, { force: true });
  }
}
