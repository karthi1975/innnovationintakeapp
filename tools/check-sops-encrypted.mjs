// Verifies a dotenv-format SOPS file is encrypted WITHOUT decrypting it and WITHOUT
// printing any value: every non-comment key must hold an ENC[...] value, except the
// sops_* metadata keys, and sops_mac must be present.
// Usage: node tools/check-sops-encrypted.mjs <file>
import { readFileSync } from 'node:fs';

export function checkSopsEnv(text) {
  const problems = [];
  let meta = 0;
  let mac = false;
  let secrets = 0;
  for (const [i, raw] of text.split(/\r?\n/).entries()) {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 1) {
      problems.push(`line ${i + 1}: not KEY=VALUE`);
      continue;
    }
    const key = line.slice(0, eq);
    const value = line.slice(eq + 1);
    if (key.startsWith('sops_')) {
      meta += 1;
      if (key === 'sops_mac') mac = true;
    } else {
      secrets += 1;
      if (!/^ENC\[.*\]$/.test(value)) problems.push(`line ${i + 1}: value of ${key} is not ENC[...]`);
    }
  }
  if (meta === 0) problems.push('no sops_* metadata found');
  if (!mac) problems.push('sops_mac missing');
  if (secrets === 0) problems.push('no encrypted keys found');
  return problems;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const file = process.argv[2];
  if (!file) {
    console.error('usage: check-sops-encrypted.mjs <file>');
    process.exit(2);
  }
  const problems = checkSopsEnv(readFileSync(file, 'utf8'));
  if (problems.length > 0) {
    console.error(`${file} is NOT a valid SOPS-encrypted file:\n  ${problems.join('\n  ')}`);
    process.exit(1);
  }
  console.log(`${file} is SOPS-encrypted (checked structurally, not decrypted).`);
}
