import React, { useEffect } from 'react';
import mammoth from 'mammoth';
import { cleanExtractedText, validateExtractedText } from '../../lib/match/parse';

export interface DocxParseRunnerProps {
  file: File;
  onExtracted: (text: string) => void;
  onError: (message: string) => void;
}

const DocxParseRunner: React.FC<DocxParseRunnerProps> = ({ file, onExtracted, onError }) => {
  useEffect(() => {
    let cancelled = false;

    const run = async () => {
      try {
        const arrayBuffer = await file.arrayBuffer();
        if (cancelled) return;

        const mod = mammoth as unknown as {
          extractRawText?: (input: { arrayBuffer: ArrayBuffer }) => Promise<{ value: string }>;
          default?: {
            extractRawText?: (input: { arrayBuffer: ArrayBuffer }) => Promise<{ value: string }>;
          };
        };
        const extractor = mod.extractRawText ?? mod.default?.extractRawText;
        if (!extractor) {
          throw new Error('DOCX reader unavailable');
        }

        const result = await extractor({ arrayBuffer });
        if (cancelled) return;

        const combined = cleanExtractedText(result.value ?? '');
        const validated = validateExtractedText(combined);
        if (!validated.ok) {
          onError(validated.error);
          return;
        }
        onExtracted(validated.text);
      } catch {
        if (!cancelled) {
          onError(
            'Could not read this DOCX file in your browser. Please verify the file or paste your CV text instead.',
          );
        }
      }
    };

    void run();

    return () => {
      cancelled = true;
    };
  }, [file, onExtracted, onError]);

  return (
    <p className="field-hint" role="status" aria-live="polite" data-testid="cv-parsing-docx">
      Reading DOCX locally on this device...
    </p>
  );
};

export default DocxParseRunner;
