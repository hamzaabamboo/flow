import { Text } from '../ui/text';
import { PageSection } from './PageSection';
import { SettingRow } from './SettingRow';

const SHORTCUTS = [
  { action: 'Open command bar', keys: '⌘K or Ctrl+K' },
  { action: 'Quick add task', keys: 'Ctrl+N' }
];

export function KeyboardShortcuts() {
  return (
    <PageSection title="Keyboard Shortcuts">
      {SHORTCUTS.map(({ action, keys }) => (
        <SettingRow key={action} title={action}>
          <Text color="fg.muted" fontFamily="mono" fontSize="sm">
            {keys}
          </Text>
        </SettingRow>
      ))}
    </PageSection>
  );
}
