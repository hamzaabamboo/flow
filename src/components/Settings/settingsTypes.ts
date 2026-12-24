import type { OutlineConfig } from './OutlineSettings';

export type SettingsSpace = 'work' | 'personal';

export interface NotificationPreferences {
  enabled: boolean;
  reminders: boolean;
  pomodoroComplete: boolean;
  taskDue: boolean;
  morningSummary: boolean;
  eveningSummary: boolean;
  summarySpaces: SettingsSpace[];
}

export interface UserSettings extends OutlineConfig {
  notifications: NotificationPreferences;
}

export const SPACE_OPTIONS: { value: SettingsSpace; label: string }[] = [
  { value: 'work', label: 'Work' },
  { value: 'personal', label: 'Personal' }
];
