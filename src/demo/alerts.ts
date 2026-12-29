import type { PlainKey } from '../i18n/types';

/** Titles of the synthetic alerts. Unlike titles from Microsoft, they are texts of this app and translated. */
export const DEMO_ALERTS = ['demo.alert.powershell', 'demo.alert.malware', 'demo.alert.signIn', 'demo.alert.file'] as const satisfies PlainKey[];
