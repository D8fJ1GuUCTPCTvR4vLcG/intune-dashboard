const configured = (import.meta.env.VITE_ENTRA_CLIENT_ID ?? '').trim();

/** Injected at build time. Null leads to a configuration error instead of a broken sign-in. */
export const CLIENT_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(configured) ? configured : null;

/** The only redirect URI: current origin plus base path, for example https://user.github.io/windows-dashboard/ */
export const appUrl = (): string => window.location.origin + import.meta.env.BASE_URL;

export const LOGIN_HOST = 'https://login.microsoftonline.com';
