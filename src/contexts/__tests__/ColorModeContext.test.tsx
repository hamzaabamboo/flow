import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ColorModeProvider, useColorMode } from '../ColorModeContext';
import { THEME_COLORS } from '../themeColors';

function Toggle() {
  const { toggleColorMode } = useColorMode();
  return <button onClick={toggleColorMode}>Toggle</button>;
}

const barColors = () =>
  [...document.querySelectorAll('meta[name="theme-color"]')].map((meta) =>
    meta.getAttribute('content')
  );

describe('ColorModeProvider', () => {
  beforeEach(() => {
    localStorage.clear();
    document.head.innerHTML = `
      <meta name="theme-color" media="(prefers-color-scheme: light)" content="#fcfcfc">
      <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#111111">`;
  });

  it('should colour the browser bar like the app, whatever the system prefers', () => {
    localStorage.setItem('color-mode', '"dark"');
    render(
      <ColorModeProvider>
        <Toggle />
      </ColorModeProvider>
    );
    expect(barColors()).toEqual([THEME_COLORS.dark, THEME_COLORS.dark]);

    fireEvent.click(screen.getByText('Toggle'));
    expect(barColors()).toEqual([THEME_COLORS.light, THEME_COLORS.light]);
  });
});
