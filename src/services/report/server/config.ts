import "server-only";

/**
 * Email delivery config (server-only):
 *   RESEND_API_KEY  Resend API key
 *   EMAIL_FROM      verified sender, e.g. "Element Compass <report@your-domain>"
 *   APP_URL         optional public URL for the "Open Element Compass" link
 * Without both RESEND_API_KEY and EMAIL_FROM, emailing is disabled and the UI offers download instead.
 */
export interface EmailConfig {
  enabled: boolean;
  apiKey?: string;
  from?: string;
  appUrl?: string;
}

export function readEmailConfig(env: Record<string, string | undefined> = process.env): EmailConfig {
  const apiKey = env.RESEND_API_KEY?.trim() || undefined;
  const from = env.EMAIL_FROM?.trim() || undefined;
  const appUrl = env.APP_URL?.trim();
  return {
    enabled: Boolean(apiKey && from),
    apiKey,
    from,
    appUrl: appUrl && /^https?:\/\//.test(appUrl) ? appUrl : undefined,
  };
}
