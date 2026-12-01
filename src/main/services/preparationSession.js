import { AsyncLocalStorage } from 'node:async_hooks';
import path from 'node:path';
import { saveFingerprint } from '../tools/jersey/planStore.js';

const activePreparation = new AsyncLocalStorage();
const retentionLimit = 640 * 1024 * 1024;
const preparationKey = (file, schema, fingerprint) =>
  JSON.stringify([file, fingerprint, schema, saveFingerprint(schema)]);

// Only worker prepare handlers enter this scope. Preview, Apply and verification
// always open private instances, even if they happen to request the same file.
export class PreparationSession {
  clear() {
    this.current = null;
  }

  retain() {
    const {heapUsed, external} = process.memoryUsage();
    if (heapUsed + external > retentionLimit) this.clear();
  }

  prime(savePath, schemaPath, fingerprint, franchise) {
    const file = path.resolve(savePath), schema = path.resolve(schemaPath);
    this.clear();
    this.current = {key:preparationKey(file, schema, fingerprint), file, schema,
      opened:Promise.resolve({franchise, savePath:file}), memo:new WeakMap()};
    this.retain();
  }

  async prepare(payload, read, { includeFingerprint = false } = {}) {
    const file = path.resolve(payload.savePath);
    const schema = path.resolve(payload.schemaPath);
    const fingerprint = saveFingerprint(file);
    if (payload.expectedSaveFingerprint && payload.expectedSaveFingerprint !== fingerprint) throw new Error('The save changed after these settings were prepared. Refresh the save before previewing.');
    const key = preparationKey(file, schema, fingerprint);
    if (this.current?.key !== key) {
      this.clear();
      this.current = {key, file, schema, opened: null, memo:new WeakMap()};
    }
    try {
      const value = await activePreparation.run(this.current, read);
      if (saveFingerprint(file) !== fingerprint) {
        throw Error('The save changed while preparing the tool. Reopen the tool to refresh its choices.');
      }
      this.retain();
      return includeFingerprint ? { ...value, preparedSaveFingerprint: fingerprint } : value;
    } catch (error) {
      this.clear();
      throw error;
    }
  }
}

export function memoForPreparation(owner,key,build) {
  const session = activePreparation.getStore();
  if (!session) return build();
  if (!session.memo.has(owner)) session.memo.set(owner,new Map());
  const values = session.memo.get(owner);
  if (!values.has(key)) values.set(key,build());
  return values.get(key);
}

export async function openForPreparation(savePath, schemaPath, openFresh) {
  const session = activePreparation.getStore();
  if (!session || session.file !== path.resolve(savePath) || session.schema !== path.resolve(schemaPath)) {
    return openFresh(savePath, schemaPath);
  }
  session.opened ??= openFresh(savePath, schemaPath);
  return session.opened;
}
