// What one document upload may carry, and the check the admin panel runs
// before sending. The numbers come with the document list
// (GET /v2/apps/:appId/sources/docs, `limits`); the defaults serve the
// onboarding pickers, which have no App to read them from yet.

export interface DocsUploadLimits {
  maxFileSizeMb: number;
  maxFiles: number;
  // null: the host's proxy sets no limit on the whole upload.
  maxRequestSizeMb: number | null;
  acceptedExtensions: string[];
}

export const DEFAULT_DOCS_LIMITS: DocsUploadLimits = {
  maxFileSizeMb: 25,
  maxFiles: 10,
  maxRequestSizeMb: 50,
  acceptedExtensions: ['pdf', 'docx', 'txt', 'md'],
};

export interface DocsUploadProblem {
  kind: 'fileTooLarge' | 'tooManyFiles' | 'requestTooLarge';
  limit: number;
  name: string;
}

type FileLike = { name: string; size: number };

const MB = 1024 * 1024;

const positive = (value: unknown, fallback: number) => (Number(value) > 0 ? Number(value) : fallback);

export function readDocsLimits(raw: unknown): DocsUploadLimits {
  if (!raw || typeof raw !== 'object') return DEFAULT_DOCS_LIMITS;
  const r = raw as Partial<DocsUploadLimits>;
  return {
    maxFileSizeMb: positive(r.maxFileSizeMb, DEFAULT_DOCS_LIMITS.maxFileSizeMb),
    maxFiles: positive(r.maxFiles, DEFAULT_DOCS_LIMITS.maxFiles),
    maxRequestSizeMb: r.maxRequestSizeMb === null ? null : positive(r.maxRequestSizeMb, DEFAULT_DOCS_LIMITS.maxRequestSizeMb as number),
    acceptedExtensions: Array.isArray(r.acceptedExtensions) && r.acceptedExtensions.length
      ? r.acceptedExtensions.map(String)
      : DEFAULT_DOCS_LIMITS.acceptedExtensions,
  };
}

// The first reason to refuse the selection, or null. Nothing is sent when
// there is one: a partly sent selection is harder to follow than a retry.
export function checkDocsUpload(files: FileLike[], limits: DocsUploadLimits): DocsUploadProblem | null {
  const big = files.find((f) => f.size > limits.maxFileSizeMb * MB);
  if (big) return { kind: 'fileTooLarge', limit: limits.maxFileSizeMb, name: big.name };
  if (files.length > limits.maxFiles) {
    return { kind: 'tooManyFiles', limit: limits.maxFiles, name: files[limits.maxFiles].name };
  }
  if (limits.maxRequestSizeMb !== null) {
    let total = 0;
    for (const f of files) {
      total += f.size;
      if (total > limits.maxRequestSizeMb * MB) {
        return { kind: 'requestTooLarge', limit: limits.maxRequestSizeMb, name: f.name };
      }
    }
  }
  return null;
}

export function docsUploadProblemText(t: (key: string) => string, problem: DocsUploadProblem): string {
  return t(`agentPanels.docsRefused.${problem.kind}`)
    .replace('{name}', () => problem.name)
    .replace('{limit}', String(problem.limit));
}

export function docsLimitsHint(t: (key: string) => string, limits: DocsUploadLimits): string {
  // markdown and htm are second spellings of md and html.
  const types = limits.acceptedExtensions.filter((e) => e !== 'markdown' && e !== 'htm').map((e) => e.toUpperCase());
  const list = types.length > 1 ? `${types.slice(0, -1).join(', ')} ${t('agentPanels.docsTypesOr')} ${types[types.length - 1]}` : types.join('');
  return t(limits.maxRequestSizeMb === null ? 'agentPanels.docsLimitsHintNoTotal' : 'agentPanels.docsLimitsHint')
    .replace('{types}', list)
    .replace('{file}', String(limits.maxFileSizeMb))
    .replace('{total}', String(limits.maxRequestSizeMb))
    .replace('{count}', String(limits.maxFiles));
}
