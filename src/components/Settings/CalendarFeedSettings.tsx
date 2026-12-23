import { useQuery } from '@tanstack/react-query';
import { Box, HStack, VStack } from 'styled-system/jsx';
import { css } from 'styled-system/css';
import { api } from '../../api/client';
import { Button } from '../ui/button';
import { FormLabel } from '../ui/form-label';
import { Input } from '../ui/input';
import { Text } from '../ui/text';
import { PageSection } from './PageSection';
import { SectionLoadError, SectionNote } from './SectionNote';
import { useCopy } from './useCopy';

const steps = css({ pl: '5', color: 'fg.muted', fontSize: 'sm', listStyleType: 'decimal' });

export function CalendarFeedSettings() {
  const copy = useCopy();
  const {
    data: feed,
    isError,
    refetch
  } = useQuery<{ url: string }>({
    queryKey: ['calendar-feed'],
    queryFn: async () => {
      const { data, error } = await api.api.calendar['feed-url'].get();
      if (error) throw new Error('Failed to fetch calendar feed URL');
      return data as { url: string };
    }
  });

  return (
    <PageSection title="Calendar Integration" meta="iCal Subscription">
      <SectionNote>
        Subscribe to your HamFlow tasks in any calendar app (Google Calendar, Apple Calendar,
        Outlook, etc.)
      </SectionNote>
      {isError && !feed && (
        <SectionLoadError
          message="Could not load the calendar address."
          onRetry={() => void refetch()}
        />
      )}
      {feed && (
        <VStack gap="4" alignItems="stretch" pb="3.5" px="3.5">
          <Box>
            <FormLabel htmlFor="calendar-feed-url">Your Calendar Feed URL</FormLabel>
            <HStack gap="2" mt="1.5">
              <Input
                id="calendar-feed-url"
                value={feed.url}
                readOnly
                onClick={(e) => e.currentTarget.select()}
                h={{ base: '11', lg: '9' }}
                fontFamily="mono"
                fontSize={{ base: 'md', lg: 'sm' }}
              />
              <Button
                variant="outline"
                size="sm"
                h={{ base: '11', lg: '9' }}
                onClick={() => void copy(feed.url, 'Calendar URL')}
              >
                Copy
              </Button>
            </HStack>
          </Box>
          <Box>
            <Text fontSize="sm" fontWeight="medium">
              How to use:
            </Text>
            <ol className={steps}>
              <li>Copy the URL above</li>
              <li>
                In your calendar app, find &quot;Add calendar by URL&quot; or &quot;Subscribe to
                calendar&quot;
              </li>
              <li>Paste the URL and save</li>
              <li>Your tasks will sync automatically (updates may take a few minutes)</li>
            </ol>
          </Box>
        </VStack>
      )}
    </PageSection>
  );
}
