import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_DOCS_LIMITS, checkDocsUpload, docsLimitsHint, readDocsLimits } from '../../src/utils/docsUploadLimits.ts';

const MB = 1024 * 1024;
const file = (name, mb) => ({ name, size: mb * MB });

test('a 150 MB file is refused by name with the per-file limit', () => {
  assert.deepEqual(checkDocsUpload([file('ok.pdf', 1), file('big.pdf', 150)], DEFAULT_DOCS_LIMITS), { kind: 'fileTooLarge', limit: 25, name: 'big.pdf' });
});

test('too many files and a too large batch are refused', () => {
  const eleven = Array.from({ length: 11 }, (_, i) => file(`${i}.txt`, 0));
  assert.equal(checkDocsUpload(eleven, DEFAULT_DOCS_LIMITS).kind, 'tooManyFiles');
  assert.deepEqual(checkDocsUpload([file('a', 20), file('b', 20), file('c', 20)], DEFAULT_DOCS_LIMITS), { kind: 'requestTooLarge', limit: 50, name: 'c' });
});

test('exactly at the limits passes; null request limit means no total check', () => {
  assert.equal(checkDocsUpload([file('a', 25), file('b', 25)], DEFAULT_DOCS_LIMITS), null);
  const open = readDocsLimits({ maxFileSizeMb: 25, maxFiles: 10, maxRequestSizeMb: null, acceptedExtensions: ['pdf'] });
  assert.equal(checkDocsUpload([file('a', 25), file('b', 25), file('c', 25)], open), null);
});

test('the hint shows the numbers the server reports', () => {
  const t = (key) => ({
    'agentPanels.docsLimitsHint': '{types}, up to {file} MB per file, {total} MB per upload, {count} files',
    'agentPanels.docsTypesOr': 'or',
  })[key] || key;
  const limits = readDocsLimits({ maxFileSizeMb: 40, maxFiles: 5, maxRequestSizeMb: 80, acceptedExtensions: ['pdf', 'docx', 'md', 'markdown', 'txt'] });
  assert.equal(docsLimitsHint(t, limits), 'PDF, DOCX, MD or TXT, up to 40 MB per file, 80 MB per upload, 5 files');
});
