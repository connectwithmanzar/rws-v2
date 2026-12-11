import { renderToStaticMarkup } from 'react-dom/server';
import { EmailLayout } from './EmailLayout';

export interface ConfirmAlertEmailProps {
  confirmUrl: string;
  unsubscribeUrl: string;
  siteUrl: string;
  interests: string[];
  consentVersion: string;
}

export function ConfirmAlertEmail({
  confirmUrl,
  unsubscribeUrl,
  siteUrl,
  interests,
  consentVersion,
}: ConfirmAlertEmailProps) {
  return (
    <EmailLayout
      previewText="Confirm your Remote Work Syndicate weekly alert subscription."
      heading="Confirm your weekly remote role alerts"
      unsubscribeUrl={unsubscribeUrl}
      siteUrl={siteUrl}
    >
      <p style={{ margin: '0 0 14px 0', fontSize: '15px', color: '#0f1b2d' }}>
        You asked to receive Remote Work Syndicate&apos;s weekly shortlist of hand-vetted remote
        roles. Click below to confirm your address — this link expires in 48 hours.
      </p>

      {interests.length > 0 && (
        <p style={{ margin: '0 0 18px 0', fontSize: '14px', color: '#434e5f' }}>
          <strong>Selected interests:</strong> {interests.join(', ')}
        </p>
      )}

      <p style={{ margin: '20px 0' }}>
        <a
          href={confirmUrl}
          style={{
            display: 'inline-block',
            backgroundColor: '#2444cc',
            color: '#ffffff',
            textDecoration: 'none',
            fontWeight: 700,
            fontSize: '15px',
            padding: '12px 22px',
            borderRadius: '10px',
          }}
        >
          Confirm alert subscription
        </a>
      </p>

      <p style={{ margin: '14px 0 0 0', fontSize: '13px', color: '#5a6576' }}>
        If the button does not work, open this link: <br />
        <a href={confirmUrl} style={{ color: '#2444cc', wordBreak: 'break-all' }}>
          {confirmUrl}
        </a>
      </p>

      <p style={{ margin: '14px 0 0 0', fontSize: '12px', color: '#5a6576' }}>
        Consent recorded ({consentVersion}). If you didn&apos;t request this, ignore this email or
        click unsubscribe below and nothing will be sent.
      </p>
    </EmailLayout>
  );
}

export function renderConfirmAlertEmail(props: ConfirmAlertEmailProps): {
  subject: string;
  html: string;
  text: string;
} {
  const markup = renderToStaticMarkup(<ConfirmAlertEmail {...props} />);
  const html = `<!doctype html>${markup}`;
  const interestLine =
    props.interests.length > 0 ? `Selected interests: ${props.interests.join(', ')}\n\n` : '';
  const text = [
    'Confirm your weekly remote role alerts — Remote Work Syndicate',
    '',
    'Click the link below within 48 hours to confirm your email alerts:',
    props.confirmUrl,
    '',
    `${interestLine}Consent version: ${props.consentVersion}`,
    `Unsubscribe: ${props.unsubscribeUrl}`,
  ].join('\n');

  return {
    subject: 'Confirm your Remote Work Syndicate alerts',
    html,
    text,
  };
}
