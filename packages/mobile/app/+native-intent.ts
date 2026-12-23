import * as Linking from 'expo-linking';

type QueryParams = Linking.ParsedURL['queryParams'];

const toRoute = (pathname: string, params: Record<string, string>) => {
  const query = Object.entries(params)
    .filter(([, value]) => value)
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join('&');
  return query ? `${pathname}?${query}` : pathname;
};

const readParam = (params: QueryParams, name: string) => {
  const value = params?.[name];
  return (Array.isArray(value) ? value[0] : value) ?? '';
};

export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    const { hostname, path: pathname, queryParams } = Linking.parse(path);
    const [target, id] = [hostname, pathname].filter(Boolean).join('/').split('/');

    switch (target) {
      case 'quick-add':
        return toRoute('/modal/quick-add', {
          sharedText: readParam(queryParams, 'text'),
          sharedTitle: readParam(queryParams, 'title'),
          sharedUrl: readParam(queryParams, 'url')
        });
      case 'command':
        return toRoute('/modal/command', { commandText: readParam(queryParams, 'text') });
      case 'agenda':
        return '/';
      case 'task':
        return id ? `/modal/task/${id}` : '/tasks';
      default:
        return path;
    }
  } catch {
    return path;
  }
}
