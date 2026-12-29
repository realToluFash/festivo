import { REGISTRATION_SOURCES } from '@soirely/api-client';
import { useLocation } from 'react-router';

const publicPaths = ['/', '/pricing', '/register', '/sign-in'];

export function useRegistrationSource(): string | undefined {
  const { pathname, search } = useLocation();
  if (!publicPaths.includes(pathname)) return undefined;

  const source = new URLSearchParams(search).get('utm_source')?.toLowerCase();
  return source != null && REGISTRATION_SOURCES.includes(source) ? source : undefined;
}

export function withRegistrationSource(path: string, source: string | undefined): string {
  return source == null ? path : `${path}?utm_source=${source}`;
}
