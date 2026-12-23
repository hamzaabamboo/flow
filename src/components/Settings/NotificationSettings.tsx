import { useMutation } from '@tanstack/react-query';
import { Sunrise, Sunset } from 'lucide-react';
import { HStack } from 'styled-system/jsx';
import { api } from '../../api/client';
import { useToaster } from '../../contexts/ToasterContext';
import { Button } from '../ui/button';
import { ChoiceButton } from './ChoiceButton';
import { PageSection } from './PageSection';
import { SettingGroupTitle, SettingRow } from './SettingRow';
import { SettingSwitch } from './SettingSwitch';
import { SPACE_OPTIONS, type NotificationPreferences, type SettingsSpace } from './settingsTypes';

const TESTS = [
  { type: 'morning', label: 'Morning', icon: Sunrise },
  { type: 'evening', label: 'Evening', icon: Sunset }
] as const;

interface NotificationSettingsProps {
  notifications: NotificationPreferences;
  onChange: (change: Partial<NotificationPreferences>) => void;
}

export function NotificationSettings({ notifications, onChange }: NotificationSettingsProps) {
  const { toast } = useToaster();
  const { summarySpaces } = notifications;

  const testSummary = useMutation({
    mutationFn: async (type: 'morning' | 'evening') => {
      const { data, error } = await api.api.settings['test-summary'].post({
        type,
        spaces: summarySpaces
      });
      if (error) {
        const value = error.value as { error?: string };
        throw new Error(value?.error || 'Failed to send via HamBot');
      }
      return data as { message: string };
    },
    onSuccess: ({ message }) =>
      toast?.(message, { title: 'HamBot Message Sent', type: 'success', duration: 5000 }),
    onError: ({ message }) => toast?.(message, { title: 'HamBot Test Failed', type: 'error' })
  });

  const toggleSpace = (space: SettingsSpace) => {
    const next = summarySpaces.includes(space)
      ? summarySpaces.filter((s) => s !== space)
      : [...summarySpaces, space];
    if (next.length > 0) onChange({ summarySpaces: next });
  };

  return (
    <PageSection title="Notifications">
      <SettingGroupTitle
        title="General Notifications"
        description="Configure how you want to receive notifications"
      />
      <SettingSwitch
        title="Enable notifications"
        description="Receive in-app notifications (Coming soon)"
        checked={notifications.enabled}
        disabled
      />
      <SettingSwitch
        title="Task reminders"
        description="Get notified before tasks are due (Coming soon)"
        checked={notifications.reminders}
        disabled
      />
      <SettingSwitch
        title="Pomodoro complete"
        description="Notify when a Pomodoro session ends (Coming soon)"
        checked={notifications.pomodoroComplete}
        disabled
      />

      <SettingGroupTitle
        title="Daily Summaries (HamBot)"
        description="Receive automated daily summaries via HamBot"
      />
      <SettingSwitch
        title="Morning summary"
        description="Daily agenda at 10:00 AM (JST)"
        checked={notifications.morningSummary}
        onChange={(morningSummary) => onChange({ morningSummary })}
      />
      <SettingSwitch
        title="Evening summary"
        description="Daily recap at 10:00 PM (JST)"
        checked={notifications.eveningSummary}
        onChange={(eveningSummary) => onChange({ eveningSummary })}
      />
      <SettingRow
        title="Summary spaces"
        description="Choose which spaces to include in summaries. At least one stays on."
      >
        <HStack role="group" aria-label="Summary spaces" gap="2">
          {SPACE_OPTIONS.map(({ value, label }) => (
            <ChoiceButton
              key={value}
              pressed={summarySpaces.includes(value)}
              onClick={() => toggleSpace(value)}
            >
              {label}
            </ChoiceButton>
          ))}
        </HStack>
      </SettingRow>
      <SettingRow title="Test summary generation" description="Send test summary via HamBot">
        {TESTS.map(({ type, label, icon: Icon }) => (
          <Button
            key={type}
            variant="outline"
            size="sm"
            h={{ base: '11', lg: '9' }}
            onClick={() => testSummary.mutate(type)}
            disabled={testSummary.isPending}
          >
            <Icon width="16" height="16" />
            {label}
          </Button>
        ))}
      </SettingRow>
    </PageSection>
  );
}
