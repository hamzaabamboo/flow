import { css } from 'styled-system/css';
import { HStack, VStack } from 'styled-system/jsx';
import { Input } from '../ui/input';
import { chooseDue, listDueChoices, NO_DUE, type DueValue } from './dueChoices';
import { FieldLabel } from './FieldLabel';

const choiceButton = css({
  borderColor: 'border.default',
  borderRadius: 'l2',
  borderWidth: '1px',
  h: { base: '11', md: '8' },
  px: '2.5',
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

interface DueFieldProps {
  value: DueValue;
  onChange: (value: DueValue) => void;
}

export function DueField({ value, onChange }: DueFieldProps) {
  return (
    <VStack gap="1.5" alignItems="stretch">
      <FieldLabel as="span" id="quick-add-due">
        Due
      </FieldLabel>
      <HStack role="group" aria-labelledby="quick-add-due" gap="1.5" flexWrap="wrap">
        {listDueChoices().map(({ value: choice, label }) => {
          const isChosen = value.choice === choice;
          return (
            <button
              key={choice}
              type="button"
              className={choiceButton}
              aria-pressed={isChosen}
              onClick={() => onChange(isChosen ? NO_DUE : chooseDue(choice, value))}
            >
              {label}
            </button>
          );
        })}
      </HStack>
      {value.choice === 'custom' && (
        <HStack gap="1.5">
          <Input
            type="date"
            aria-label="Due date"
            value={value.date}
            onChange={(e) => onChange({ ...value, date: e.target.value })}
            w="auto"
            h={{ base: '11', md: '9' }}
            fontSize={{ base: 'md', md: 'sm' }}
          />
          <Input
            type="time"
            aria-label="Due time (optional)"
            value={value.time}
            onChange={(e) => onChange({ ...value, time: e.target.value })}
            w="auto"
            h={{ base: '11', md: '9' }}
            fontSize={{ base: 'md', md: 'sm' }}
          />
        </HStack>
      )}
    </VStack>
  );
}
