export const MAX_CV_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_CV_TEXT_CHARS = 100_000;
export const MIN_CV_READABLE_CHARS = 20;

export type CvFileKind = 'pdf' | 'docx' | 'txt' | 'unsupported';

export function detectCvFileKind(fileName: string, mimeType = ''): CvFileKind {
  const lowerName = fileName.trim().toLowerCase();
  const lowerMime = mimeType.trim().toLowerCase();

  if (lowerName.endsWith('.pdf') || lowerMime === 'application/pdf') {
    return 'pdf';
  }
  if (
    lowerName.endsWith('.docx') ||
    lowerMime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return 'docx';
  }
  if (
    lowerName.endsWith('.txt') ||
    lowerName.endsWith('.md') ||
    lowerName.endsWith('.rtf') ||
    lowerMime === 'text/plain' ||
    lowerMime === 'text/markdown'
  ) {
    return 'txt';
  }
  return 'unsupported';
}

export function cleanExtractedText(raw: string): string {
  const withoutNulls = raw.replace(/\0/g, ' ');
  // Strip non-printable ASCII control chars except tab/newline/CR
  let cleaned = '';
  for (let i = 0; i < withoutNulls.length; i += 1) {
    const code = withoutNulls.charCodeAt(i);
    if (code === 9 || code === 10 || code === 13 || code >= 32) {
      cleaned += withoutNulls[i] ?? '';
    }
  }
  return cleaned
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, MAX_CV_TEXT_CHARS);
}

export function validateExtractedText(
  rawText: string,
): { ok: true; text: string } | { ok: false; error: string } {
  const cleaned = cleanExtractedText(rawText);
  if (cleaned.length < MIN_CV_READABLE_CHARS) {
    return {
      ok: false,
      error:
        'Could not extract enough readable text from this file (it may be scanned, empty, or password-protected). Please paste your CV text instead.',
    };
  }
  // Ensure there is real readable word content, not binary gibberish
  const letterMatches = cleaned.match(/[A-Za-z0-9]/g) ?? [];
  if (letterMatches.length < 15 || letterMatches.length / cleaned.length < 0.25) {
    return {
      ok: false,
      error:
        'This file appears unreadable or contains mostly non-text data. Please paste your CV text instead.',
    };
  }
  return { ok: true, text: cleaned };
}
