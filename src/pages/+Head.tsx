import { getAssetUrl } from '~/utils/assets';

export function Head() {
  return (
    <>
      <link rel="manifest" href={getAssetUrl('/manifest.webmanifest')} />
      <link rel="apple-touch-icon" href={getAssetUrl('/apple-touch-icon-180x180.png')} />
      <meta name="theme-color" media="(prefers-color-scheme: light)" content="#fcfcfc" />
      <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#111111" />
    </>
  );
}
