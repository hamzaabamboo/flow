import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { Box, HStack } from 'styled-system/jsx';
import { api } from '../../api/client';
import { useToaster } from '../../contexts/ToasterContext';
import { useDialogs } from '../../utils/useDialogs';
import { Button } from '../ui/button';
import { IconButton } from '../ui/icon-button';
import { Switch } from '../ui/switch';
import { CalendarFields, EMPTY_CALENDAR, type CalendarForm } from './CalendarFields';
import { PageSection } from './PageSection';
import { SectionLoadError, SectionNote } from './SectionNote';
import { SettingRow } from './SettingRow';
import { SettingsDialog } from './SettingsDialog';

const TAP_SIZE = { base: '11', lg: '9' } as const;

interface ExternalCalendar extends CalendarForm {
  id: string;
  enabled: boolean;
}

interface ApiResult {
  data: unknown;
  error: { value?: unknown } | null;
}

interface CalendarRoutes {
  (params: { id: string }): {
    patch: (body: Partial<CalendarForm & { enabled: boolean }>) => Promise<ApiResult>;
    delete: () => Promise<ApiResult>;
  };
  get: () => Promise<ApiResult>;
  post: (body: CalendarForm) => Promise<ApiResult>;
}

const calendarRoutes = api.api['external-calendars'] as unknown as CalendarRoutes;

const describeError = (error: { value?: unknown }, fallback: string) =>
  (error.value as { error?: string } | null | undefined)?.error || fallback;

export function ExternalCalendarSettings() {
  const queryClient = useQueryClient();
  const { toast } = useToaster();
  const { confirm } = useDialogs();
  const [isOpen, setIsOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<CalendarForm>(EMPTY_CALENDAR);

  const {
    data: calendars,
    isError,
    refetch
  } = useQuery<ExternalCalendar[]>({
    queryKey: ['external-calendars'],
    queryFn: async () => {
      const { data, error } = await calendarRoutes.get();
      if (error) throw new Error('Failed to fetch external calendars');
      return (data ?? []) as ExternalCalendar[];
    }
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['external-calendars'] });
    void queryClient.invalidateQueries({ queryKey: ['calendar'] });
  };
  const showDone = (message: string) => toast?.(message, { title: 'Success', type: 'success' });
  const showError = ({ message }: Error) => toast?.(message, { title: 'Error', type: 'error' });

  const saveCalendar = useMutation({
    mutationFn: async ({ id, data }: { id: string | null; data: CalendarForm }) => {
      const { error } = id
        ? await calendarRoutes({ id }).patch(data)
        : await calendarRoutes.post(data);
      if (error) {
        throw new Error(describeError(error, `Failed to ${id ? 'update' : 'add'} calendar`));
      }
    },
    onSuccess: (_, { id }) => {
      refresh();
      setIsOpen(false);
      showDone(`Calendar ${id ? 'updated' : 'added'} successfully`);
    },
    onError: showError
  });

  const toggleCalendar = useMutation({
    mutationFn: async ({ id, enabled }: { id: string; enabled: boolean }) => {
      const { error } = await calendarRoutes({ id }).patch({ enabled });
      if (error) throw new Error('Failed to update calendar');
    },
    onSuccess: refresh,
    onError: showError
  });

  const deleteCalendar = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await calendarRoutes({ id }).delete();
      if (error) throw new Error('Failed to delete calendar');
    },
    onSuccess: () => {
      refresh();
      showDone('Calendar deleted successfully');
    },
    onError: showError
  });

  const openForm = (calendar?: ExternalCalendar) => {
    setEditingId(calendar?.id ?? null);
    setForm(
      calendar
        ? {
            name: calendar.name,
            icalUrl: calendar.icalUrl,
            space: calendar.space,
            color: calendar.color
          }
        : EMPTY_CALENDAR
    );
    setIsOpen(true);
  };

  const handleDelete = async ({ id, name }: ExternalCalendar) => {
    const confirmed = await confirm({
      title: 'Delete calendar',
      description: `Delete "${name}"? Its events leave your agenda. The calendar itself is not changed.`,
      confirmText: 'Delete',
      variant: 'danger'
    });
    if (confirmed) deleteCalendar.mutate(id);
  };

  return (
    <PageSection
      title="External Calendars"
      actions={
        <Button variant="outline" size="sm" h={TAP_SIZE} onClick={() => openForm()}>
          <Plus width="16" height="16" />
          Add Calendar
        </Button>
      }
    >
      <SectionNote>
        Subscribe to external iCal feeds (Google Calendar, Outlook, etc.) to view events in your
        agenda.
      </SectionNote>
      {isError && !calendars && (
        <SectionLoadError message="Could not load your calendars." onRetry={() => void refetch()} />
      )}
      {calendars?.length === 0 && <SectionNote>No external calendars added yet.</SectionNote>}
      {calendars?.map((calendar) => (
        <SettingRow
          key={calendar.id}
          titleId={`calendar-${calendar.id}`}
          title={calendar.name}
          description={
            <HStack as="span" gap="1.5" textTransform="capitalize">
              <Box
                as="span"
                data-calendar-color={calendar.color}
                borderRadius="full"
                w="2.5"
                h="2.5"
                bg="colorPalette.default"
              />
              {calendar.space}
            </HStack>
          }
        >
          <Switch
            ids={{ label: `calendar-${calendar.id}` }}
            minH="11"
            px="2"
            checked={calendar.enabled}
            onCheckedChange={(e) => toggleCalendar.mutate({ id: calendar.id, enabled: e.checked })}
          />
          <IconButton
            variant="ghost"
            size="sm"
            w={TAP_SIZE}
            h={TAP_SIZE}
            aria-label={`Edit calendar ${calendar.name}`}
            onClick={() => openForm(calendar)}
          >
            <Pencil width="16" height="16" />
          </IconButton>
          <IconButton
            variant="ghost"
            size="sm"
            w={TAP_SIZE}
            h={TAP_SIZE}
            colorPalette="red"
            aria-label={`Delete calendar ${calendar.name}`}
            onClick={() => void handleDelete(calendar)}
          >
            <Trash2 width="16" height="16" />
          </IconButton>
        </SettingRow>
      ))}

      <SettingsDialog
        open={isOpen}
        title={editingId ? 'Edit External Calendar' : 'Add External Calendar'}
        description={
          editingId
            ? 'Update your external calendar subscription settings.'
            : 'Subscribe to an iCal feed from Google Calendar, Outlook, or any .ics URL.'
        }
        submitLabel={editingId ? 'Update Calendar' : 'Add Calendar'}
        isSaving={saveCalendar.isPending}
        canSubmit={Boolean(form.name && form.icalUrl)}
        onSubmit={() => saveCalendar.mutate({ id: editingId, data: form })}
        onClose={() => setIsOpen(false)}
      >
        <CalendarFields value={form} onChange={setForm} />
      </SettingsDialog>
    </PageSection>
  );
}
