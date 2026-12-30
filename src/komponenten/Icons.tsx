import type { ReactNode } from 'react';

const Icon = ({ children }: { children: ReactNode }) => (
  <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

export const IconLinks = () => <Icon><path d="m15 5-7 7 7 7" /></Icon>;
export const IconRechts = () => <Icon><path d="m9 5 7 7-7 7" /></Icon>;
export const IconPlus = () => <Icon><path d="M12 5v14M5 12h14" /></Icon>;
export const IconKalender = () => <Icon><rect x="3.5" y="5" width="17" height="15.5" rx="3" /><path d="M3.5 10h17M8 3v4M16 3v4" /></Icon>;
export const IconPapierkorb = () => <Icon><path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5" /></Icon>;
export const IconBild = () => <Icon><rect x="3" y="4.5" width="18" height="15" rx="3" /><circle cx="8.5" cy="10" r="1.6" /><path d="m4 17 5-4 3.5 2.5L16 12l5 4.5" /></Icon>;
export const IconKamera = () => <Icon><path d="M4 7.5h3.5L9 5h6l1.5 2.5H20a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8.5a1 1 0 0 1 1-1z" /><circle cx="12" cy="13" r="3.5" /></Icon>;
export const IconOrt = () => <Icon><path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z" /><circle cx="12" cy="10" r="2.3" /></Icon>;
export const IconWechseln = () => <Icon><path d="M4 11a8 8 0 0 1 14-4.5L20 8.5M20 4v4.5h-4.5M20 13a8 8 0 0 1-14 4.5L4 15.5M4 20v-4.5h4.5" /></Icon>;
export const IconMikrofon = () => <Icon><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" /></Icon>;
export const IconRegler = () => <Icon><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></Icon>;
export const IconSuche = () => <Icon><circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 5 5" /></Icon>;
export const IconBefehl = () => <Icon><path d="M4 5.5h16a1 1 0 0 1 1 1V16a1 1 0 0 1-1 1h-8l-4.5 3.5V17H4a1 1 0 0 1-1-1V6.5a1 1 0 0 1 1-1z" /><path d="M8 10v2.5M12 8.5V14M16 10v2.5" /></Icon>;
export const IconBuch = () => <Icon><path d="M12 6.5C10 5 7 4.5 3.5 5v13.5C7 18 10 18.5 12 20c2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5zM12 6.5V20" /></Icon>;
export const IconZu = () => <Icon><path d="M6 6l12 12M18 6 6 18" /></Icon>;
export const IconHaken = () => <Icon><path d="m5 12.5 4.5 4.5L19 7.5" /></Icon>;
