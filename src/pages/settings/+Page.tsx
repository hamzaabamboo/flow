import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { VStack } from 'styled-system/jsx';
import { api } from '../../api/client';
import { ApiTokenSettings } from '../../components/Settings/ApiTokenSettings';
import { AppearanceSettings } from '../../components/Settings/AppearanceSettings';
import { CalendarFeedSettings } from '../../components/Settings/CalendarFeedSettings';
import { DataSettings } from '../../components/Settings/DataSettings';
import { ExternalCalendarSettings } from '../../components/Settings/ExternalCalendarSettings';
import { KeyboardShortcuts } from '../../components/Settings/KeyboardShortcuts';
import { NotificationSettings } from '../../components/Settings/NotificationSettings';
import { OutlineSettings } from '../../components/Settings/OutlineSettings';
import { PageLoadError, PageLoading } from '../../components/Settings/PageStatus';
import type {
  NotificationPreferences,
  UserSettings
} from '../../components/Settings/settingsTypes';
import { PageHeader } from '../../components/ui/page-header';
import { useToaster } from '../../contexts/ToasterContext';

export default function SettingsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToaster();

  const {
    data: settings,
    isError,
    refetch
  } = useQuery<UserSettings>({
    queryKey: ['settings'],
    queryFn: async () => {
      const { data, error } = await api.api.settings.get();
      if (error) throw new Error('Failed to fetch settings');
      return data as unknown as UserSettings;
    }
  });

  const updateSettings = useMutation({
    mutationFn: async (change: Partial<UserSettings>) => {
      const { error } = await api.api.settings.patch(change);
      if (error) throw new Error('Failed to update settings');
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['notes', 'enabled'] });
      toast?.('Settings updated successfully', { title: 'Success', type: 'success' });
    },
    onError: ({ message }) => toast?.(message, { title: 'Error', type: 'error' }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['settings'] })
  });

  const changeNotifications = (change: Partial<NotificationPreferences>) => {
    if (!settings) return;
    const notifications = { ...settings.notifications, ...change };
    queryClient.setQueryData<UserSettings>(['settings'], { ...settings, notifications });
    updateSettings.mutate({ notifications });
  };

  const renderSettings = () => {
    if (settings) {
      return (
        <>
          <NotificationSettings
            notifications={settings.notifications}
            onChange={changeNotifications}
          />
          <CalendarFeedSettings />
          <ExternalCalendarSettings />
          <ApiTokenSettings />
          <OutlineSettings
            saved={settings}
            isSaving={updateSettings.isPending}
            onSave={(config) => updateSettings.mutate(config)}
          />
          <AppearanceSettings />
          <KeyboardShortcuts />
          <DataSettings />
        </>
      );
    }
    if (isError) {
      return (
        <PageLoadError message="Could not load your settings." onRetry={() => void refetch()} />
      );
    }
    return <PageLoading label="Loading settings..." />;
  };

  return (
    <VStack gap="4" alignItems="stretch" w="full" maxW="3xl">
      <PageHeader title="Settings" description="Manage your preferences and notifications" />
      {renderSettings()}
    </VStack>
  );
}
