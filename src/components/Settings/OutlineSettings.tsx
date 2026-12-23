import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileText } from 'lucide-react';
import { Portal } from '@ark-ui/react/portal';
import { Box, VStack, HStack, Center } from '../../../styled-system/jsx';
import * as Card from '../ui/styled/card';
import * as Fieldset from '../ui/styled/fieldset';
import * as Select from '../ui/styled/select';
import { createListCollection } from '../ui/select';
import { Button } from '../ui/button';
import { FormLabel } from '../ui/form-label';
import { Heading } from '../ui/heading';
import { Input } from '../ui/input';
import { Spinner } from '../ui/spinner';
import { Text } from '../ui/text';
import { api } from '../../api/client';

export interface OutlineConfig {
  outlineApiUrl?: string;
  outlineApiKey?: string;
  outlineCollectionId?: string;
}

interface OutlineCollection {
  id: string;
  name: string;
}

interface OutlineSettingsProps {
  saved: OutlineConfig;
  isSaving: boolean;
  onSave: (config: OutlineConfig) => void;
}

export function OutlineSettings({ saved, isSaving, onSave }: OutlineSettingsProps) {
  const [draft, setDraft] = useState<OutlineConfig>({});
  const apiUrl = draft.outlineApiUrl ?? saved.outlineApiUrl ?? '';
  const apiKey = draft.outlineApiKey ?? saved.outlineApiKey ?? '';
  const collectionId = draft.outlineCollectionId ?? saved.outlineCollectionId ?? '';
  const isConfigured = Boolean(saved.outlineApiUrl && saved.outlineApiKey);

  const { data: collections = [], isLoading } = useQuery<OutlineCollection[]>({
    queryKey: ['outline-collections', saved.outlineApiUrl, saved.outlineApiKey],
    queryFn: async () => {
      const { data, error } = await api.api.notes.collections.get();
      if (error) return [];
      const result = data as { data?: OutlineCollection[] } | undefined;
      return result?.data || [];
    },
    enabled: isConfigured
  });

  const collectionOptions = createListCollection({
    items: collections.map(({ id, name }) => ({ label: name, value: id }))
  });

  return (
    <Card.Root>
      <Card.Header>
        <HStack gap="2">
          <FileText width="20" height="20" />
          <Heading size="lg">Outline Integration</Heading>
        </HStack>
      </Card.Header>
      <Card.Body>
        <Fieldset.Root>
          <Fieldset.Legend>Note-Taking Integration</Fieldset.Legend>
          <VStack gap="4" alignItems="stretch" mt="4">
            <Fieldset.HelperText>
              Connect your Outline instance to link tasks with detailed notes and documentation.
            </Fieldset.HelperText>

            <Box>
              <FormLabel htmlFor="outline-api-url">Outline API URL</FormLabel>
              <Input
                id="outline-api-url"
                placeholder="https://app.getoutline.com or https://your-instance.com"
                value={apiUrl}
                onChange={(e) => setDraft({ ...draft, outlineApiUrl: e.target.value })}
              />
              <Text fontSize="xs" color="fg.muted" mt="1">
                Your Outline instance URL (e.g., https://app.getoutline.com or
                https://outline.yourdomain.com). The /api path will be added automatically.
              </Text>
            </Box>

            <Box>
              <FormLabel htmlFor="outline-api-key">API Key</FormLabel>
              <Input
                id="outline-api-key"
                type="password"
                placeholder="Enter your Outline API key"
                value={apiKey}
                onChange={(e) => setDraft({ ...draft, outlineApiKey: e.target.value })}
              />
              <Text fontSize="xs" color="fg.muted" mt="1">
                Get your API key from Outline Settings → API & Apps
              </Text>
            </Box>

            <Box>
              <FormLabel>Default Collection (Optional)</FormLabel>
              {isLoading ? (
                <Center p="4">
                  <Spinner size="sm" />
                </Center>
              ) : collections.length > 0 ? (
                <Select.Root
                  positioning={{ sameWidth: true }}
                  collection={collectionOptions}
                  value={collectionId ? [collectionId] : []}
                  onValueChange={(e) =>
                    setDraft({ ...draft, outlineCollectionId: e.value[0] || '' })
                  }
                >
                  <Select.Control>
                    <Select.Trigger>
                      <Select.ValueText placeholder="Select a collection" />
                    </Select.Trigger>
                  </Select.Control>
                  <Portal>
                    <Select.Positioner>
                      <Select.Content>
                        {collectionOptions.items.map((item) => (
                          <Select.Item key={item.value} item={item}>
                            <Select.ItemText>{item.label}</Select.ItemText>
                          </Select.Item>
                        ))}
                      </Select.Content>
                    </Select.Positioner>
                  </Portal>
                </Select.Root>
              ) : (
                <Text fontSize="sm" color="fg.muted">
                  {isConfigured
                    ? 'No collections found. Create a collection in Outline first.'
                    : 'Configure API URL and Key to load collections'}
                </Text>
              )}
              <Text fontSize="xs" color="fg.muted" mt="1">
                Default collection for creating new notes from tasks
              </Text>
            </Box>

            <HStack gap="2" justifyContent="flex-end">
              <Button variant="outline" size="sm" onClick={() => setDraft({})}>
                Reset
              </Button>
              <Button
                size="sm"
                onClick={() =>
                  onSave({
                    outlineApiUrl: apiUrl,
                    outlineApiKey: apiKey,
                    outlineCollectionId: collectionId || undefined
                  })
                }
                disabled={!apiUrl || !apiKey || isSaving}
                loading={isSaving}
              >
                Save Outline Settings
              </Button>
            </HStack>

            {isConfigured && (
              <Box
                p="3"
                borderWidth="1px"
                borderRadius="l2"
                borderColor="border.emphasized"
                bg="green.subtle"
              >
                <Text fontSize="sm" fontWeight="medium" color="green.fg">
                  ✓ Outline integration is configured
                </Text>
              </Box>
            )}
          </VStack>
        </Fieldset.Root>
      </Card.Body>
    </Card.Root>
  );
}
