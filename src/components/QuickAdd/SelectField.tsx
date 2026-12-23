import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { css } from 'styled-system/css';
import { Box, VStack } from 'styled-system/jsx';
import { FieldLabel } from './FieldLabel';

const select = css({
  appearance: 'none',
  borderColor: 'border.default',
  borderRadius: 'l2',
  borderWidth: '1px',
  w: 'full',
  h: { base: '11', md: '9' },
  pr: '8',
  pl: '2.5',
  color: 'fg.default',
  fontSize: { base: 'md', md: 'sm' },
  textOverflow: 'ellipsis',
  bg: 'bg.default',
  cursor: 'pointer',
  _disabled: { color: 'fg.disabled', cursor: 'not-allowed' }
});

interface SelectFieldProps {
  id: string;
  label: string;
  value: string;
  disabled?: boolean;
  onChange: (value: string) => void;
  children: ReactNode;
}

export function SelectField({ id, label, value, disabled, onChange, children }: SelectFieldProps) {
  return (
    <VStack gap="1.5" alignItems="stretch" minW="0">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Box position="relative">
        <select
          id={id}
          className={select}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
        >
          {children}
        </select>
        <Box
          position="absolute"
          top="0"
          right="2.5"
          bottom="0"
          display="flex"
          alignItems="center"
          color="fg.muted"
          pointerEvents="none"
        >
          <ChevronDown width="16" height="16" aria-hidden />
        </Box>
      </Box>
    </VStack>
  );
}
