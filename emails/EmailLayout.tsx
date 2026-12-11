import type { ReactNode } from 'react';

interface EmailLayoutProps {
  previewText: string;
  heading: string;
  children: ReactNode;
  unsubscribeUrl: string;
  siteUrl: string;
}

export function EmailLayout({
  previewText,
  heading,
  children,
  unsubscribeUrl,
  siteUrl,
}: EmailLayoutProps) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>{heading}</title>
      </head>
      <body
        style={{
          margin: 0,
          padding: '24px 12px',
          backgroundColor: '#f3f5f4',
          color: '#0f1b2d',
          fontFamily: "'Figtree', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
          lineHeight: 1.55,
        }}
      >
        <div style={{ display: 'none', maxHeight: 0, overflow: 'hidden' }}>{previewText}</div>
        <table
          role="presentation"
          cellPadding={0}
          cellSpacing={0}
          width="100%"
          style={{ maxWidth: '620px', margin: '0 auto' }}
        >
          <tbody>
            <tr>
              <td
                style={{
                  backgroundColor: '#0f1b2d',
                  color: '#ffffff',
                  padding: '18px 24px',
                  borderRadius: '14px 14px 0 0',
                }}
              >
                <a
                  href={siteUrl}
                  style={{
                    color: '#ffffff',
                    textDecoration: 'none',
                    fontWeight: 800,
                    fontSize: '18px',
                    letterSpacing: '-0.02em',
                  }}
                >
                  Remote Work Syndicate
                </a>
              </td>
            </tr>
            <tr>
              <td
                style={{
                  backgroundColor: '#fbfcfb',
                  borderLeft: '1.5px solid #d5dad8',
                  borderRight: '1.5px solid #d5dad8',
                  borderBottom: '1.5px solid #d5dad8',
                  borderRadius: '0 0 14px 14px',
                  padding: '28px 24px',
                }}
              >
                <h1
                  style={{
                    margin: '0 0 16px 0',
                    fontSize: '24px',
                    lineHeight: 1.2,
                    color: '#0f1b2d',
                  }}
                >
                  {heading}
                </h1>
                {children}
                <hr
                  style={{
                    border: 0,
                    borderTop: '1px solid #d5dad8',
                    margin: '28px 0 16px 0',
                  }}
                />
                <p style={{ margin: '0 0 8px 0', fontSize: '13px', color: '#434e5f' }}>
                  Every listing on Remote Work Syndicate links directly to the employer&apos;s
                  original posting. No pay-to-rank; affiliate links are labelled in plain English.
                </p>
                <p style={{ margin: 0, fontSize: '13px', color: '#434e5f' }}>
                  Don&apos;t want these alerts anymore?{' '}
                  <a href={unsubscribeUrl} style={{ color: '#2444cc', fontWeight: 600 }}>
                    Unsubscribe in one click
                  </a>
                  .
                </p>
              </td>
            </tr>
          </tbody>
        </table>
      </body>
    </html>
  );
}
