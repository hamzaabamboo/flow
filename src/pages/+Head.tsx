import { THEME_COLORS } from '~/contexts/themeColors';
import { getAssetUrl } from '~/utils/assets';

export function Head() {
  return (
    <>
      <link rel="manifest" href={getAssetUrl('/manifest.webmanifest')} />
      <link rel="apple-touch-icon" href={getAssetUrl('/apple-touch-icon-180x180.png')} />
      <meta name="theme-color" media="(prefers-color-scheme: light)" content={THEME_COLORS.light} />
      <meta name="theme-color" media="(prefers-color-scheme: dark)" content={THEME_COLORS.dark} />
    </>
  );
}
