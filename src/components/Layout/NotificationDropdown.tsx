import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, Clock, X } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { VStack, HStack, Box } from '../../../styled-system/jsx';
import * as Popover from '../ui/styled/popover';
import { IconButton } from '../ui/icon-button';
import { Text } from '../ui/text';
import { Badge } from '../ui/badge';
import { useToaster } from '../../contexts/ToasterContext';
import { api } from '../../api/client';

interface Reminder {
  id: string;
  taskId: string | null;
  reminderTime: string;
  message: string;
  sent: boolean;
  createdAt: string;
}

export function NotificationDropdown() {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const { toast } = useToaster();

  // Fetch upcoming reminders (API returns only unsent, future reminders)
  const { data: reminders = [], isError } = useQuery<Reminder[]>({
    queryKey: ['reminders', 'upcoming'],
    queryFn: async () => {
      const { data, error } = await api.api.reminders.get();
      if (error) throw new Error('Failed to fetch reminders');
      return data as unknown as Reminder[];
    },
    refetchInterval: 30000 // Refetch every 30 seconds
  });

  const upcomingCount = reminders.length;

  const cancelReminder = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await api.api.reminders({ id }).delete();
      if (error) throw new Error('Could not cancel the reminder. Try again.');
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['reminders'] }),
    onError: (error) => toast?.(error.message, { title: 'Error', type: 'error' })
  });

  return (
    <Popover.Root open={open} onOpenChange={({ open: nextOpen }) => setOpen(nextOpen)}>
      <Popover.Trigger asChild>
        <IconButton
          variant="ghost"
          size="sm"
          aria-label="Notifications"
          position="relative"
          w={{ base: '11', lg: '9' }}
          h={{ base: '11', lg: '9' }}
          color="fg.muted"
          _hover={{ bg: 'bg.subtle' }}
        >
          <Bell width="20" height="20" />
          {upcomingCount > 0 && (
            <Box
              colorPalette="red"
              display="flex"
              position="absolute"
              top="1"
              right="1"
              justifyContent="center"
              alignItems="center"
              borderRadius="full"
              boxSize="4"
              bg="colorPalette.default"
            >
              <Text color="white" fontSize="2xs" fontWeight="bold">
                {upcomingCount > 9 ? '9+' : upcomingCount}
              </Text>
            </Box>
          )}
        </IconButton>
      </Popover.Trigger>

      <Popover.Positioner>
        <Popover.Content w="350px" maxW="calc(100vw - 24px)" maxH="400px" overflow="auto">
          <Popover.Arrow>
            <Popover.ArrowTip />
          </Popover.Arrow>

          <VStack gap="3" alignItems="stretch">
            <HStack justifyContent="space-between" alignItems="center">
              <Text fontSize="sm" fontWeight="semibold">
                Upcoming Reminders
              </Text>
              <Popover.CloseTrigger asChild>
                <IconButton variant="ghost" size="xs" aria-label="Close">
                  <X width="16" height="16" />
                </IconButton>
              </Popover.CloseTrigger>
            </HStack>

            {reminders.length === 0 ? (
              <Box py="8" textAlign="center">
                <Text color="fg.muted" fontSize="sm">
                  {isError ? 'Could not load your reminders' : 'No upcoming reminders'}
                </Text>
              </Box>
            ) : (
              <VStack gap="2" alignItems="stretch">
                {reminders.map((reminder) => (
                  <Box
                    key={reminder.id}
                    position="relative"
                    borderColor="border.default"
                    borderRadius="md"
                    borderWidth="1px"
                    p="3"
                    bg="bg.subtle"
                    _hover={{ bg: 'bg.muted' }}
                  >
                    <HStack gap="2" alignItems="start">
                      <Box flexShrink="0" mt="0.5">
                        <Clock width="16" height="16" color="fg.muted" />
                      </Box>
                      <VStack flex="1" gap="1" alignItems="start">
                        <Text fontSize="sm" lineHeight="1.4">
                          {reminder.message}
                        </Text>
                        <Badge size="sm" variant="subtle">
                          in {formatDistanceToNow(new Date(reminder.reminderTime))}
                        </Badge>
                      </VStack>
                      <IconButton
                        variant="ghost"
                        size="xs"
                        aria-label="Cancel reminder"
                        title="Cancel reminder"
                        disabled={cancelReminder.isPending}
                        onClick={() => cancelReminder.mutate(reminder.id)}
                        flexShrink="0"
                      >
                        <X width="14" height="14" />
                      </IconButton>
                    </HStack>
                  </Box>
                ))}
              </VStack>
            )}
          </VStack>
        </Popover.Content>
      </Popover.Positioner>
    </Popover.Root>
  );
}
