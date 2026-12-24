import type { ReactNode } from 'react';
import { css } from 'styled-system/css';
import { Box } from 'styled-system/jsx';

export const navRow = css({
  display: 'flex',
  position: 'relative',
  gap: '2.5',
  alignItems: 'center',
  borderRadius: 'l2',
  w: 'full',
  minH: { base: '11', lg: '34px' },
  px: '2',
  color: 'fg.muted',
  fontSize: { base: 'md', lg: 'sm' },
  fontWeight: 'medium',
  textAlign: 'left',
  cursor: 'pointer',
  _hover: { color: 'fg.default', bg: 'bg.subtle' },
  '&[aria-current=page]': {
    color: 'fg.default',
    bg: 'bg.muted',
    _before: {
      content: '""',
      position: 'absolute',
      left: '0',
      insetBlock: '1.5',
      borderRadius: 'full',
      w: '2px',
      bg: 'colorPalette.default'
    }
  },
  '& svg': { flexShrink: '0', w: '4', h: '4' }
});

export function RowNote({ children }: { children: ReactNode }) {
  return (
    <Box as="span" ml="auto" color="fg.muted" fontSize="xs" fontVariantNumeric="tabular-nums">
      {children}
    </Box>
  );
}
