import {randomUUID} from 'node:crypto';
import {readFile, writeFile} from 'node:fs/promises';
import path from 'node:path';

// Keep the original in place, including when a lock also prevents backup.
export async function readRecoverableJson(file, validate) {
  let bytes;
  try {
    bytes = await readFile(file);
    const value = JSON.parse(bytes.toString('utf8'));
    if (!validate(value)) throw Error('Invalid saved data');
    return {value};
  } catch (error) {
    if (bytes === undefined && error.code === 'ENOENT') return {};
    let backup;
    try {
      bytes ??= await readFile(file);
      const candidate = file + '.corrupt-' + randomUUID();
      await writeFile(candidate, bytes, {flag: 'wx', mode: 0o600});
      backup = path.basename(candidate);
    } catch {/* An unreadable file stays untouched until it can be recovered. */}
    const name = path.basename(file);
    return {warning: backup
      ? `Could not read ${name}. A backup was saved as ${backup}. Recover the original before saving changes, then restart TurboSave.`
      : `Could not read ${name} or create a backup. Recover the original before saving changes, then restart TurboSave.`};
  }
}
