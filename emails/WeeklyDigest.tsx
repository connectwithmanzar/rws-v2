import { renderToStaticMarkup } from 'react-dom/server';
import type { DigestRoleItem } from '../src/schemas/alerts';
import { EmailLayout } from './EmailLayout';

export interface WeeklyDigestEmailProps {
  subject: string;
  weekStart: string;
  intro: string | null;
  roles: DigestRoleItem[];
  siteUrl: string;
  unsubscribeUrl?: string;
}

export function WeeklyDigestEmail({
  subject,
  weekStart,
  intro,
  roles,
  siteUrl,
  unsubscribeUrl = '{{{RESEND_UNSUBSCRIBE_URL}}}',
}: WeeklyDigestEmailProps) {
  return (
    <EmailLayout
      previewText={`${roles.length} vetted remote roles for the week of ${weekStart}.`}
      heading={subject}
      unsubscribeUrl={unsubscribeUrl}
      siteUrl={siteUrl}
    >
      <p style={{ margin: '0 0 12px 0', fontSize: '13px', fontWeight: 700, color: '#5a6576' }}>
        WEEK OF {weekStart} · {roles.length} VETTED ROLES
      </p>

      {intro && <p style={{ margin: '0 0 20px 0', fontSize: '15px', color: '#0f1b2d' }}>{intro}</p>}

      {roles.map((role) => (
        <div
          key={role.id}
          style={{
            marginBottom: '16px',
            padding: '16px',
            borderRadius: '10px',
            border: '1.5px solid #d5dad8',
            backgroundColor: '#ffffff',
          }}
        >
          <p style={{ margin: '0 0 4px 0', fontSize: '12px', fontWeight: 700, color: '#5a6576' }}>
            {role.companyName} · {role.workTypeLabel} · {role.locationLabel}
          </p>
          <h2 style={{ margin: '0 0 6px 0', fontSize: '17px', lineHeight: 1.3 }}>
            <a href={role.roleUrl} style={{ color: '#0f1b2d', textDecoration: 'none' }}>
              {role.title}
            </a>
          </h2>
          <p style={{ margin: '0 0 10px 0', fontSize: '14px', fontWeight: 700, color: '#1f6b4a' }}>
            {role.payLabel}
          </p>
          <p style={{ margin: '0 0 12px 0', fontSize: '14px', color: '#434e5f' }}>{role.summary}</p>
          <p style={{ margin: 0, fontSize: '13px' }}>
            <a href={role.roleUrl} style={{ color: '#2444cc', fontWeight: 700 }}>
              View role &amp; verification notes
            </a>
            {' · '}
            <a href={role.applyRedirectUrl} style={{ color: '#434e5f', fontWeight: 600 }}>
              Apply on employer site
            </a>
          </p>
        </div>
      ))}

      <p style={{ margin: '20px 0 0 0' }}>
        <a
          href={`${siteUrl}/jobs`}
          style={{
            display: 'inline-block',
            backgroundColor: '#2444cc',
            color: '#ffffff',
            textDecoration: 'none',
            fontWeight: 700,
            fontSize: '14px',
            padding: '11px 18px',
            borderRadius: '10px',
          }}
        >
          Search all live roles
        </a>
      </p>
    </EmailLayout>
  );
}

export function renderWeeklyDigestEmail(props: WeeklyDigestEmailProps): {
  subject: string;
  html: string;
  text: string;
} {
  const markup = renderToStaticMarkup(<WeeklyDigestEmail {...props} />);
  const html = `<!doctype html>${markup}`;
  const unsubscribeLine = props.unsubscribeUrl ?? '{{{RESEND_UNSUBSCRIBE_URL}}}';
  const lines: string[] = [
    props.subject,
    `Week of ${props.weekStart}`,
    '',
    ...(props.intro ? [props.intro, ''] : []),
  ];

  for (const role of props.roles) {
    lines.push(`${role.title} — ${role.companyName}`);
    lines.push(`${role.workTypeLabel} | ${role.locationLabel} | ${role.payLabel}`);
    lines.push(role.summary);
    lines.push(`View & apply: ${role.roleUrl}`);
    lines.push('');
  }

  lines.push(`Browse all vetted roles: ${props.siteUrl}/jobs`);
  lines.push(`Unsubscribe: ${unsubscribeLine}`);

  return {
    subject: props.subject,
    html,
    text: lines.join('\n'),
  };
}
