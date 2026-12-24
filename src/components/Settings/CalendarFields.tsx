import { Box, HStack } from 'styled-system/jsx';
import { css } from 'styled-system/css';
import { FormLabel } from '../ui/form-label';
import { Input } from '../ui/input';
import * as RadioButtonGroup from '../ui/styled/radio-button-group';
import { Text } from '../ui/text';
import { ChoiceButton } from './ChoiceButton';
import { SPACE_OPTIONS, type SettingsSpace } from './settingsTypes';

const COLORS = ['blue', 'green', 'purple', 'orange', 'red', 'pink', 'teal', 'cyan'];

const srOnly = css({ srOnly: true });

export interface CalendarForm {
  name: string;
  icalUrl: string;
  space: SettingsSpace;
  color: string;
}

export const EMPTY_CALENDAR: CalendarForm = {
  name: '',
  icalUrl: '',
  space: 'work',
  color: 'blue'
};

interface CalendarFieldsProps {
  value: CalendarForm;
  onChange: (value: CalendarForm) => void;
}

export function CalendarFields({ value, onChange }: CalendarFieldsProps) {
  return (
    <>
      <Box>
        <FormLabel htmlFor="calendar-name">Calendar Name</FormLabel>
        <Input
          id="calendar-name"
          h={{ base: '11', md: '10' }}
          placeholder="Work Calendar"
          value={value.name}
          onChange={(e) => onChange({ ...value, name: e.target.value })}
        />
      </Box>

      <Box>
        <FormLabel htmlFor="calendar-url">iCal URL</FormLabel>
        <Input
          id="calendar-url"
          type="url"
          h={{ base: '11', md: '10' }}
          placeholder="https://calendar.google.com/..."
          value={value.icalUrl}
          onChange={(e) => onChange({ ...value, icalUrl: e.target.value })}
        />
        <Text mt="1" color="fg.muted" fontSize="xs">
          Paste the public iCal subscription URL
        </Text>
      </Box>

      <Box>
        <Text id="calendar-space" mb="1.5" fontSize="sm" fontWeight="medium">
          Space
        </Text>
        <HStack role="group" aria-labelledby="calendar-space" gap="2">
          {SPACE_OPTIONS.map(({ value: space, label }) => (
            <ChoiceButton
              key={space}
              pressed={value.space === space}
              onClick={() => onChange({ ...value, space })}
            >
              {label}
            </ChoiceButton>
          ))}
        </HStack>
      </Box>

      <RadioButtonGroup.Root
        value={value.color}
        onValueChange={(e) => e.value && onChange({ ...value, color: e.value })}
      >
        <RadioButtonGroup.Label>Color</RadioButtonGroup.Label>
        <HStack gap="2" flexWrap="wrap">
          {COLORS.map((color) => (
            <RadioButtonGroup.Item key={color} value={color} minW="11" h="11" px="2">
              <RadioButtonGroup.ItemControl />
              <RadioButtonGroup.ItemHiddenInput />
              <RadioButtonGroup.ItemText>
                <span className={srOnly}>{color}</span>
                <Box data-calendar-color={color}>
                  <Box borderRadius="full" w="6" h="6" bg="colorPalette.default" />
                </Box>
              </RadioButtonGroup.ItemText>
            </RadioButtonGroup.Item>
          ))}
        </HStack>
      </RadioButtonGroup.Root>
    </>
  );
}
