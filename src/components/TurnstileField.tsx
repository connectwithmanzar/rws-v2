import { useEffect, useId, useRef } from 'react';

export interface TurnstileFieldProps {
  siteKey: string;
  isTestMode: boolean;
  onTokenChange: (token: string) => void;
}

declare global {
  interface Window {
    turnstile?: {
      render: (
        el: HTMLElement,
        opts: {
          sitekey: string;
          callback?: (token: string) => void;
          'expired-callback'?: () => void;
          'error-callback'?: () => void;
          theme?: 'light' | 'dark' | 'auto';
        },
      ) => string;
      reset?: (widgetId?: string) => void;
    };
  }
}

export function TurnstileField({ siteKey, isTestMode, onTokenChange }: TurnstileFieldProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const fallbackId = useId();

  useEffect(() => {
    if (isTestMode) {
      // Test mode lets offline CI/preview tests submit cleanly when challenges.cloudflare.com isn't loaded.
      onTokenChange('preview-test-turnstile-ok');
    }

    // CI and local preview pass a live site key, but localhost is not on that key's
    // hostname list. Test mode already supplies the preview token, so do not load the widget.
    if (!siteKey || isTestMode) return;

    let cancelled = false;
    const renderWidget = () => {
      if (cancelled || !containerRef.current || !window.turnstile) return;
      if (widgetIdRef.current) return;
      widgetIdRef.current = window.turnstile.render(containerRef.current, {
        sitekey: siteKey,
        theme: 'light',
        callback: (token) => onTokenChange(token),
        'expired-callback': () => onTokenChange(isTestMode ? 'preview-test-turnstile-ok' : ''),
        'error-callback': () => onTokenChange(isTestMode ? 'preview-test-turnstile-ok' : ''),
      });
    };

    if (window.turnstile) {
      renderWidget();
    } else {
      const existingScript = document.querySelector<HTMLScriptElement>(
        'script[src*="challenges.cloudflare.com/turnstile"]',
      );
      if (!existingScript) {
        const script = document.createElement('script');
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        script.async = true;
        script.defer = true;
        script.addEventListener('load', renderWidget, { once: true });
        document.head.appendChild(script);
      } else {
        existingScript.addEventListener('load', renderWidget, { once: true });
      }
    }

    return () => {
      cancelled = true;
    };
  }, [siteKey, isTestMode, onTokenChange]);

  return (
    <div className="turnstile-box">
      <div id={fallbackId} ref={containerRef} />
      {isTestMode ? (
        <p style={{ margin: 0 }}>
          Human verification check active (Cloudflare Turnstile test mode).
        </p>
      ) : !siteKey ? (
        <p style={{ margin: 0 }}>Turnstile site key is not configured in this environment.</p>
      ) : null}
    </div>
  );
}
