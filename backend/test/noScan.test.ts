// "No scan and no filter" (ARCH data model): no ScanCommand and no FilterExpression anywhere in backend source,
// and the DynamoDB SDK is reached only through adapters/dynamodb.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = fileURLToPath(new URL('../src', import.meta.url));

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? sources(p) : p.endsWith('.ts') ? [p] : [];
  });
}

describe('backend source', () => {
  const files = sources(SRC);

  it('has no ScanCommand and no FilterExpression', () => {
    const offenders = files.filter((f) => /ScanCommand|FilterExpression|\bScanInput\b/.test(readFileSync(f, 'utf8')) && !f.endsWith('.test.ts'));
    expect(offenders.map((f) => relative(SRC, f))).toEqual([]);
  });

  it('constructs DynamoDB clients only in adapters/dynamodb', () => {
    const offenders = files.filter((f) => /new DynamoDBClient|DynamoDBDocumentClient\.from/.test(readFileSync(f, 'utf8')) && !relative(SRC, f).startsWith('adapters/dynamodb/'));
    expect(offenders.map((f) => relative(SRC, f))).toEqual([]);
  });

  it('keeps the AWS SDK out of use-cases', () => {
    const offenders = files.filter((f) => relative(SRC, f).startsWith('usecases/') && /@aws-sdk/.test(readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });
});
