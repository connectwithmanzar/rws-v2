import React, { useEffect } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { cleanExtractedText, validateExtractedText } from '../../lib/match/parse';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface PdfParseRunnerProps {
  file: File;
  onExtracted: (text: string) => void;
  onError: (message: string) => void;
}

const PdfParseRunner: React.FC<PdfParseRunnerProps> = ({ file, onExtracted, onError }) => {
  useEffect(() => {
    let cancelled = false;
    let activeTask: ReturnType<typeof pdfjsLib.getDocument> | null = null;

    const run = async () => {
      try {
        const buffer = await file.arrayBuffer();
        if (cancelled) return;

        activeTask = pdfjsLib.getDocument({
          data: new Uint8Array(buffer),
          useSystemFonts: true,
        });
        const pdf = await activeTask.promise;
        if (cancelled) {
          await pdf.cleanup();
          return;
        }

        const pageTexts: string[] = [];
        const maxPages = Math.min(pdf.numPages, 25);
        for (let pageNum = 1; pageNum <= maxPages; pageNum += 1) {
          if (cancelled) break;
          const page = await pdf.getPage(pageNum);
          const content = await page.getTextContent();
          const line = content.items
            .map((item) => ('str' in item && typeof item.str === 'string' ? item.str : ''))
            .join(' ');
          pageTexts.push(line);
        }
        await pdf.cleanup();
        await activeTask.destroy();
        if (cancelled) return;

        const combined = cleanExtractedText(pageTexts.join('\n'));
        const validated = validateExtractedText(combined);
        if (!validated.ok) {
          onError(validated.error);
          return;
        }
        onExtracted(validated.text);
      } catch {
        if (!cancelled) {
          onError(
            'Could not read this PDF in your browser. It may be scanned, corrupted, or password-protected. Paste your CV text instead.',
          );
        }
      }
    };

    void run();

    return () => {
      cancelled = true;
      if (activeTask) {
        void activeTask.destroy();
      }
    };
  }, [file, onExtracted, onError]);

  return (
    <p className="field-hint" role="status" aria-live="polite" data-testid="cv-parsing-pdf">
      Reading PDF locally on this device...
    </p>
  );
};

export default PdfParseRunner;
