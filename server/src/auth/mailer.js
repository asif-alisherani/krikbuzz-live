import nodemailer from 'nodemailer';

/**
 * Outbound mail for account flows (currently password reset).
 *
 * Configuration (environment):
 * - SMTP_URL: e.g. smtp://user:pass@smtp.example.com:587 — when absent the
 *   mailer is "not configured" and sends nothing (the caller logs that fact
 *   WITHOUT the token; reset tokens must never be written to logs).
 * - MAIL_FROM: From header (default "KrikBuzz Live <no-reply@localhost>").
 * - APP_BASE_URL (fallback APP_ORIGIN): public app origin used to build the
 *   reset link `${base}/?reset=<token>`, matching the client's reset card.
 *
 * A custom `transport` with sendMail() can be injected (tests, other relays).
 */
export function resetLink(baseUrl, token) {
  const base = String(baseUrl || '').replace(/\/+$/, '');
  return `${base}/?reset=${encodeURIComponent(token)}`;
}

export function createMailer({env = process.env, transport = null} = {}) {
  const from = (env.MAIL_FROM || '').trim() || 'KrikBuzz Live <no-reply@localhost>';
  const baseUrl = (env.APP_BASE_URL || env.APP_ORIGIN || 'http://localhost:5173').trim();
  let activeTransport = transport;
  if (!activeTransport && env.SMTP_URL) {
    activeTransport = nodemailer.createTransport(env.SMTP_URL);
  }
  return {
    configured: Boolean(activeTransport),
    async sendPasswordReset({to, token}) {
      if (!activeTransport) return {delivered: false, reason: 'not_configured'};
      await activeTransport.sendMail({
        from,
        to,
        subject: 'Reset your KrikBuzz Live password',
        text: [
          'We received a request to reset your KrikBuzz Live password.',
          '',
          `Open this link within 30 minutes to choose a new password: ${resetLink(baseUrl, token)}`,
          '',
          'If you did not request this, ignore this email — your password will not change.',
          'For your safety the link works once and expires quickly.'
        ].join('\n')
      });
      return {delivered: true};
    }
  };
}
