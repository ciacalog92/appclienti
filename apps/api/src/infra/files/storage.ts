/**
 * Archivio file (PDF, foto). In produzione: bucket privato Supabase Storage o
 * campo file PocketBase. I file non sono mai pubblici: si scaricano con link
 * firmati a scadenza generati dall'API.
 */
export interface StoredFile {
  bytes: Uint8Array;
  mime: string;
}

export interface FileStorage {
  put(key: string, bytes: Uint8Array, mime: string): Promise<void>;
  get(key: string): Promise<StoredFile | null>;
  delete(key: string): Promise<void>;
}

export class MemoryFileStorage implements FileStorage {
  private readonly files = new Map<string, StoredFile>();
  async put(key: string, bytes: Uint8Array, mime: string) {
    this.files.set(key, { bytes, mime });
  }
  async get(key: string) {
    return this.files.get(key) ?? null;
  }
  async delete(key: string) {
    this.files.delete(key);
  }
}

/** Sottoinsieme di supabase-js Storage usato dall'adapter. */
export interface SupabaseStorageLike {
  storage: {
    from(bucket: string): {
      upload(path: string, body: Uint8Array, opts: { contentType: string; upsert: boolean }): Promise<{ error: { message: string } | null }>;
      download(path: string): Promise<{ data: Blob | null; error: { message: string } | null }>;
      remove(paths: string[]): Promise<{ error: { message: string } | null }>;
    };
  };
}

export class SupabaseFileStorage implements FileStorage {
  constructor(
    private readonly client: SupabaseStorageLike,
    private readonly bucket = 'documents',
  ) {}
  async put(key: string, bytes: Uint8Array, mime: string) {
    const { error } = await this.client.storage.from(this.bucket).upload(key, bytes, { contentType: mime, upsert: true });
    if (error) throw new Error(`Storage: ${error.message}`);
  }
  async get(key: string) {
    const { data, error } = await this.client.storage.from(this.bucket).download(key);
    if (error || !data) return null;
    return { bytes: new Uint8Array(await data.arrayBuffer()), mime: data.type || 'application/octet-stream' };
  }
  async delete(key: string) {
    await this.client.storage.from(this.bucket).remove([key]);
  }
}
