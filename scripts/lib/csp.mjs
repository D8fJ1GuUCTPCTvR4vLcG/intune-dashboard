// frame-ancestors is ignored in meta tags and therefore documented as a hosting limitation.
export const CONTENT_SECURITY_POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self' https://login.microsoftonline.com https://graph.microsoft.com",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');
