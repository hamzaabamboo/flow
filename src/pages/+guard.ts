import { redirect } from 'vike/abort';
import type { PageContextServer } from 'vike/types';

export const guard = (pageContext: PageContextServer) => {
  const { urlParsed, urlPathname, user } = pageContext;

  // Allow access to login page
  if (urlPathname === '/login') {
    return;
  }

  // Check authentication
  if (!user) {
    const returnUrl = `${urlPathname}${urlParsed.searchOriginal ?? ''}`;
    throw redirect(`/login?returnUrl=${encodeURIComponent(returnUrl)}`);
  }
};
