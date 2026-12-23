import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Trash2, X } from 'lucide-react';
import { Box, HStack } from 'styled-system/jsx';
import { api } from '../../api/client';
import { useToaster } from '../../contexts/ToasterContext';
import { useDialogs } from '../../utils/useDialogs';
import { Button } from '../ui/button';
import { FormLabel } from '../ui/form-label';
import { IconButton } from '../ui/icon-button';
import { Input } from '../ui/input';
import { Text } from '../ui/text';
import { PageSection } from './PageSection';
import { SectionLoadError, SectionNote } from './SectionNote';
import { SettingRow } from './SettingRow';
import { SettingsDialog } from './SettingsDialog';
import { useCopy } from './useCopy';

const TAP_SIZE = { base: '11', lg: '9' } as const;

interface ApiToken {
  id: string;
  name: string;
  lastUsedAt: string | null;
  createdAt: string;
}

const describeUse = ({ createdAt, lastUsedAt }: ApiToken) =>
  [
    `Created: ${new Date(createdAt).toLocaleDateString()}`,
    lastUsedAt && `Last used: ${new Date(lastUsedAt).toLocaleDateString()}`
  ]
    .filter(Boolean)
    .join(' • ');

export function ApiTokenSettings() {
  const queryClient = useQueryClient();
  const { toast } = useToaster();
  const { confirm } = useDialogs();
  const copy = useCopy();
  const [isOpen, setIsOpen] = useState(false);
  const [name, setName] = useState('');
  const [createdToken, setCreatedToken] = useState<string | null>(null);

  const {
    data: tokens,
    isError,
    refetch
  } = useQuery<ApiToken[]>({
    queryKey: ['api-tokens'],
    queryFn: async () => {
      const { data, error } = await api.api['api-tokens'].get();
      if (error) throw new Error('Failed to fetch API tokens');
      return data as unknown as ApiToken[];
    }
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['api-tokens'] });
  const showError = ({ message }: Error) => toast?.(message, { title: 'Error', type: 'error' });

  const createToken = useMutation({
    mutationFn: async (tokenName: string) => {
      const { data, error } = await api.api['api-tokens'].post({ name: tokenName });
      if (error) throw new Error('Failed to create API token');
      return data as { token: string };
    },
    onSuccess: ({ token }) => {
      void refresh();
      setCreatedToken(token);
      setIsOpen(false);
      setName('');
      toast?.("API token created successfully. Copy it now - you won't see it again!", {
        title: 'Token Created',
        type: 'success',
        duration: 8000
      });
    },
    onError: showError
  });

  const deleteToken = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await api.api['api-tokens']({ id }).delete();
      if (error) throw new Error('Failed to delete API token');
    },
    onSuccess: () => {
      void refresh();
      toast?.('API token deleted successfully', { title: 'Token Deleted', type: 'success' });
    },
    onError: showError
  });

  const handleDelete = async (token: ApiToken) => {
    const confirmed = await confirm({
      title: 'Delete API token',
      description: `Delete "${token.name}"? Apps that use it lose access. This cannot be undone.`,
      confirmText: 'Delete',
      variant: 'danger'
    });
    if (confirmed) deleteToken.mutate(token.id);
  };

  return (
    <PageSection
      title="API Tokens"
      actions={
        <Button variant="outline" size="sm" h={TAP_SIZE} onClick={() => setIsOpen(true)}>
          Create Token
        </Button>
      }
    >
      <SectionNote>
        API tokens allow external applications to access your HamFlow data. Keep them secure!
      </SectionNote>

      {createdToken && (
        <Box borderColor="border.subtle" borderTopWidth="1px" py="2" px="3.5" bg="bg.subtle">
          <HStack gap="2" justifyContent="space-between">
            <Text fontSize="sm" fontWeight="semibold">
              Your new API token
            </Text>
            <IconButton
              variant="ghost"
              size="sm"
              w={TAP_SIZE}
              h={TAP_SIZE}
              onClick={() => setCreatedToken(null)}
              aria-label="Close"
            >
              <X width="16" height="16" />
            </IconButton>
          </HStack>
          <Text color="fg.muted" fontSize="sm">
            Copy this token now - it won&apos;t be shown again for security reasons.
          </Text>
          <HStack gap="2" my="2">
            <Input
              aria-label="New API token"
              value={createdToken}
              readOnly
              onClick={(e) => e.currentTarget.select()}
              h={TAP_SIZE}
              fontFamily="mono"
              fontSize={{ base: 'md', lg: 'sm' }}
            />
            <Button
              variant="outline"
              size="sm"
              h={TAP_SIZE}
              onClick={() => void copy(createdToken, 'API token')}
            >
              <Copy width="16" height="16" />
              Copy
            </Button>
          </HStack>
        </Box>
      )}

      {isError && !tokens && (
        <SectionLoadError
          message="Could not load your API tokens."
          onRetry={() => void refetch()}
        />
      )}
      {!isError && !tokens && <SectionNote>Loading API tokens...</SectionNote>}
      {tokens?.length === 0 && (
        <SectionNote>
          No API tokens yet. Create one to get started with external integrations.
        </SectionNote>
      )}
      {tokens?.map((token) => (
        <SettingRow key={token.id} title={token.name} description={describeUse(token)}>
          <IconButton
            variant="ghost"
            size="sm"
            w={TAP_SIZE}
            h={TAP_SIZE}
            colorPalette="red"
            aria-label={`Delete token ${token.name}`}
            onClick={() => void handleDelete(token)}
          >
            <Trash2 width="16" height="16" />
          </IconButton>
        </SettingRow>
      ))}

      <SettingsDialog
        open={isOpen}
        title="Create API Token"
        description="Create a new API token for external integrations like Raycast."
        submitLabel="Create Token"
        isSaving={createToken.isPending}
        canSubmit={Boolean(name.trim())}
        onSubmit={() => createToken.mutate(name.trim())}
        onClose={() => setIsOpen(false)}
      >
        <Box>
          <FormLabel htmlFor="token-name">Token Name</FormLabel>
          <Input
            id="token-name"
            h={{ base: '11', md: '10' }}
            placeholder="My Raycast Extension"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Box>
      </SettingsDialog>
    </PageSection>
  );
}
