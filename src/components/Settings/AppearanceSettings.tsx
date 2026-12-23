import { HStack } from 'styled-system/jsx';
import { useColorMode } from '../../contexts/ColorModeContext';
import { useSpace } from '../../contexts/SpaceContext';
import { Text } from '../ui/text';
import { ChoiceButton } from './ChoiceButton';
import { PageSection } from './PageSection';
import { SettingRow } from './SettingRow';

const THEMES = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' }
] as const;

export function AppearanceSettings() {
  const { colorMode, setColorMode } = useColorMode();
  const { currentSpace } = useSpace();

  return (
    <PageSection title="Appearance">
      <SettingRow title="Theme" description="Saved on this device">
        <HStack role="group" aria-label="Theme" gap="2">
          {THEMES.map(({ value, label }) => (
            <ChoiceButton
              key={value}
              pressed={colorMode === value}
              onClick={() => setColorMode(value)}
            >
              {label}
            </ChoiceButton>
          ))}
        </HStack>
      </SettingRow>
      <SettingRow
        title="Default space"
        description="HamFlow opens in the space you used last on this device"
      >
        <Text fontSize="sm" textTransform="capitalize">
          {currentSpace}
        </Text>
      </SettingRow>
    </PageSection>
  );
}
