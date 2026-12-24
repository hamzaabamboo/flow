import type { ReactNode } from 'react';
import { css } from 'styled-system/css';

const choice = css({
  borderColor: 'border.default',
  borderRadius: 'l2',
  borderWidth: '1px',
  minW: '11',
  h: { base: '11', lg: '9' },
  px: '3',
  color: 'fg.default',
  fontSize: 'sm',
  fontWeight: 'medium',
  whiteSpace: 'nowrap',
  cursor: 'pointer',
  _hover: { bg: 'bg.subtle' },
  '&[aria-pressed=true]': {
    borderColor: 'colorPalette.default',
    color: 'colorPalette.text',
    bg: 'colorPalette.a3'
  }
});

interface ChoiceButtonProps {
  pressed: boolean;
  onClick: () => void;
  children: ReactNode;
}

export function ChoiceButton({ pressed, onClick, children }: ChoiceButtonProps) {
  return (
    <button type="button" className={choice} aria-pressed={pressed} onClick={onClick}>
      {children}
    </button>
  );
}
