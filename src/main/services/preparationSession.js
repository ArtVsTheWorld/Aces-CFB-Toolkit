import { AsyncLocalStorage } from 'node:async_hooks';
import path from 'node:path';
import { saveFingerprint } from '../tools/jersey/planStore.js';

const activePreparation = new AsyncLocalStorage();
const retentionLimit = 640 * 1024 * 1024;
const preparationKey = (file, schema, fingerprint, schemaFingerprint) =>
  JSON.stringify([file, fingerprint, schema, schemaFingerprint]);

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

  prime(savePath, schemaPath, fingerprint, franchise, schemaFingerprint) {
    const file = path.resolve(savePath), schema = path.resolve(schemaPath);
    this.clear();
    this.current = {key:preparationKey(file, schema, fingerprint, schemaFingerprint), file, schema,
      opened:Promise.resolve({franchise, savePath:file}), memo:new WeakMap()};
    this.retain();
  }

  async prepare(payload, read, { includeFingerprint = false } = {}) {
    const file = path.resolve(payload.savePath);
    const schema = path.resolve(payload.schemaPath);
    const fingerprint = saveFingerprint(file), schemaFingerprint = saveFingerprint(schema);
    if (payload.expectedSaveFingerprint && payload.expectedSaveFingerprint !== fingerprint) {
      this.clear();
      throw new Error('The save changed after these settings were prepared. Refresh the save before previewing.');
    }
    const key = preparationKey(file, schema, fingerprint, schemaFingerprint);
    if (this.current?.key !== key) {
      this.clear();
      this.current = {key, file, schema, opened: null, memo:new WeakMap()};
    }
    const session = this.current;
    const afterVerification = [];
    const verifiedInputs = {
      savePath:file, schemaPath:schema, fingerprint, schemaFingerprint,
      get opened() { return session.opened; },
      onVerified:callback => afterVerification.push(callback)
    };
    try {
      const value = await activePreparation.run(session, () => read(verifiedInputs));
      if (saveFingerprint(file) !== fingerprint) {
        throw Error('The save changed while preparing the tool. Reopen the tool to refresh its choices.');
      }
      if (saveFingerprint(schema) !== schemaFingerprint) {
        throw Error('The save schema changed while preparing the tool. Reopen the tool to refresh its choices.');
      }
      if (this.current === session) {
        afterVerification.forEach(callback => callback());
        this.retain();
      }
      return includeFingerprint ? { ...value, preparedSaveFingerprint: fingerprint } : value;
    } catch (error) {
      if (this.current === session) this.clear();
      throw error;
    }
  }
}

export function memoForPreparation(owner,key,build,copy=value=>value) {
  const session = activePreparation.getStore();
  if (!session || !owner) return build();
  if (!session.memo.has(owner)) session.memo.set(owner,new Map());
  const values = session.memo.get(owner);
  if (!values.has(key)) values.set(key,build());
  return copy(values.get(key));
}

export async function openForPreparation(savePath, schemaPath, openFresh) {
  const session = activePreparation.getStore();
  if (!session || session.file !== path.resolve(savePath) || session.schema !== path.resolve(schemaPath)) {
    return openFresh(savePath, schemaPath);
  }
  session.opened ??= openFresh(savePath, schemaPath);
  return session.opened;
}
