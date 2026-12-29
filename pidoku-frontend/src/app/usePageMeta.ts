import { useEffect } from 'react';
import { useLocation } from 'react-router';
import { applyPageMeta } from './seo';

/** The tab's title, and what search engines are told about the page (seo.ts). */
export function usePageMeta() {
  const { pathname } = useLocation();
  useEffect(() => applyPageMeta(document, pathname), [pathname]);
}
