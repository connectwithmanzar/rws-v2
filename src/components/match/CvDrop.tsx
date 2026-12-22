import React, { Suspense, useCallback, useRef, useState } from 'react';
import { AlertTriangle, FileText, Lock, Upload } from 'lucide-react';
import { MAX_CV_FILE_BYTES, detectCvFileKind, validateExtractedText } from '../../lib/match/parse';

const LazyPdfParseRunner = React.lazy(() => import('./PdfParseRunner'));
const LazyDocxParseRunner = React.lazy(() => import('./DocxParseRunner'));

export interface CvDropProps {
  initialText?: string;
  onParsedText: (text: string) => void;
  onBack: () => void;
}

type PendingBinary = { kind: 'pdf'; file: File } | { kind: 'docx'; file: File } | null;

const CvDrop: React.FC<CvDropProps> = ({ initialText = '', onParsedText, onBack }) => {
  const [pastedText, setPastedText] = useState(initialText);
  const [pendingBinary, setPendingBinary] = useState<PendingBinary>(null);
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const focusPasteArea = useCallback(() => {
    setPendingBinary(null);
    textareaRef.current?.focus();
    textareaRef.current?.scrollIntoView({ behavior: 'auto', block: 'center' });
  }, []);

  const handleFile = useCallback(
    async (file: File) => {
      setErrorMessage(null);
      setSelectedFileName(file.name);

      if (file.size === 0) {
        setPendingBinary(null);
        setErrorMessage(
          'That file is empty. Please choose another file or paste your CV text instead.',
        );
        return;
      }

      if (file.size > MAX_CV_FILE_BYTES) {
        setPendingBinary(null);
        setErrorMessage(
          'File is larger than 5 MB. Please upload a smaller CV or paste the plain text below.',
        );
        return;
      }

      const kind = detectCvFileKind(file.name, file.type);
      if (kind === 'pdf') {
        setPendingBinary({ kind: 'pdf', file });
        return;
      }
      if (kind === 'docx') {
        setPendingBinary({ kind: 'docx', file });
        return;
      }
      if (kind === 'txt') {
        try {
          const text = await file.text();
          const validated = validateExtractedText(text);
          if (!validated.ok) {
            setErrorMessage(validated.error);
            return;
          }
          onParsedText(validated.text);
        } catch {
          setErrorMessage('Could not read that text file. Please paste your CV text below.');
        }
        return;
      }

      setPendingBinary(null);
      setErrorMessage(
        'Unsupported file type. Upload a PDF, DOCX, or TXT file — or paste your CV text below.',
      );
    },
    [onParsedText],
  );

  const handleBinaryExtracted = useCallback(
    (text: string) => {
      setPendingBinary(null);
      onParsedText(text);
    },
    [onParsedText],
  );

  const handleBinaryError = useCallback((message: string) => {
    setPendingBinary(null);
    setErrorMessage(message);
  }, []);

  const handlePasteSubmit = (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage(null);
    const validated = validateExtractedText(pastedText);
    if (!validated.ok) {
      setErrorMessage(validated.error);
      return;
    }
    onParsedText(validated.text);
  };

  return (
    <section className="match-card" aria-labelledby="cv-drop-heading" data-testid="cv-drop-panel">
      <div className="match-card__head">
        <div>
          <h2 id="cv-drop-heading" className="match-card__title">
            Upload or paste your CV
          </h2>
          <p className="match-card__sub">
            Accepted formats: PDF, DOCX, or plain text (max 5 MB). Nothing leaves your browser.
          </p>
        </div>
        <button type="button" className="jobs-btn jobs-btn--quiet" onClick={onBack}>
          Back
        </button>
      </div>

      <div className="match-privacy-inline">
        <Lock size={16} strokeWidth={1.75} aria-hidden="true" />
        <span>
          <strong>Your CV never leaves this device.</strong> PDF and DOCX parsing run strictly in
          local browser memory with zero uploads.
        </span>
      </div>

      <div
        className={dragActive ? 'match-dropzone is-drag-active' : 'match-dropzone'}
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          const dropped = e.dataTransfer.files?.[0];
          if (dropped) {
            void handleFile(dropped);
          }
        }}
      >
        <Upload size={24} strokeWidth={1.75} aria-hidden="true" />
        <p className="match-dropzone__title">
          {selectedFileName ? `Selected: ${selectedFileName}` : 'Drop your CV file here'}
        </p>
        <p className="field-hint">
          Supports .pdf, .docx, .txt, or .md — parsed completely on-device
        </p>

        <input
          ref={fileInputRef}
          id="cv-file-input"
          type="file"
          aria-label="Upload CV file (PDF, DOCX, or TXT)"
          tabIndex={-1}
          accept=".pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
          className="sr-only"
          onChange={(e) => {
            const picked = e.target.files?.[0];
            if (picked) {
              void handleFile(picked);
            }
          }}
        />
        <button
          type="button"
          className="jobs-btn jobs-btn--primary"
          onClick={() => fileInputRef.current?.click()}
          disabled={pendingBinary !== null}
        >
          <FileText size={16} strokeWidth={1.75} aria-hidden="true" />
          Choose CV file
        </button>

        {pendingBinary && (
          <Suspense
            fallback={
              <p className="field-hint" role="status" aria-live="polite">
                Loading on-device file reader...
              </p>
            }
          >
            {pendingBinary.kind === 'pdf' ? (
              <LazyPdfParseRunner
                file={pendingBinary.file}
                onExtracted={handleBinaryExtracted}
                onError={handleBinaryError}
              />
            ) : (
              <LazyDocxParseRunner
                file={pendingBinary.file}
                onExtracted={handleBinaryExtracted}
                onError={handleBinaryError}
              />
            )}
          </Suspense>
        )}
      </div>

      {errorMessage && (
        <div
          className="jobs-state-panel jobs-state-panel--error"
          role="alert"
          data-testid="cv-parse-error"
        >
          <AlertTriangle size={20} strokeWidth={1.75} aria-hidden="true" />
          <div>
            <h3 className="jobs-state-panel__title">Could not read that file</h3>
            <p className="jobs-state-panel__desc">{errorMessage}</p>
            <div className="jobs-state-panel__actions">
              <button
                type="button"
                className="jobs-btn jobs-btn--primary"
                onClick={focusPasteArea}
                data-testid="paste-instead-btn"
              >
                Paste text instead
              </button>
              <button
                type="button"
                className="jobs-btn jobs-btn--quiet"
                onClick={() => fileInputRef.current?.click()}
              >
                Try another file
              </button>
            </div>
          </div>
        </div>
      )}

      <form className="match-paste-form" onSubmit={handlePasteSubmit}>
        <div className="field">
          <label className="field-label" htmlFor="cv-paste-textarea">
            Or paste CV text directly
          </label>
          <span className="field-hint">
            Paste plain text from your resume or LinkedIn summary. Only skills, work preferences,
            and location hints are extracted locally.
          </span>
          <textarea
            ref={textareaRef}
            id="cv-paste-textarea"
            className="textarea"
            rows={7}
            placeholder="Paste your CV text, key skills, tools, location, and preferred hours..."
            value={pastedText}
            onChange={(e) => setPastedText(e.target.value)}
          />
        </div>
        <div className="match-actions-row">
          <button type="submit" className="jobs-btn jobs-btn--primary">
            Extract skills on this device
          </button>
        </div>
      </form>
    </section>
  );
};

export default CvDrop;
