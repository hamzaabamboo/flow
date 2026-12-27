import { Trash2 } from 'lucide-react';
import { VStack } from 'styled-system/jsx';
import { ChatInput } from '../../components/Chat/ChatInput';
import { ChatMessages } from '../../components/Chat/ChatMessages';
import { useChat } from '../../components/Chat/useChat';
import { Button } from '../../components/ui/button';
import { PageHeader } from '../../components/ui/page-header';
import { useSpace } from '../../contexts/SpaceContext';
import { useDialogs } from '../../utils/useDialogs';

export default function ChatPage() {
  const { currentSpace } = useSpace();
  const { confirm } = useDialogs();
  const { messages, isWaiting, isUnanswered, problem, send, retry, settle, clear } =
    useChat(currentSpace);

  const handleClear = async () => {
    const confirmed = await confirm({
      title: 'Clear Chat',
      description: `Delete the ${currentSpace} conversation on this device? Your tasks stay as they are.`,
      confirmText: 'Clear',
      variant: 'danger'
    });
    if (confirmed) clear();
  };

  return (
    <VStack
      data-bottom-input
      gap={{ base: '3', lg: '4' }}
      alignItems="stretch"
      w="full"
      maxW="3xl"
      h={{
        base: 'calc(100dvh - var(--top-bar-height) - var(--bottom-bar-height) - 24px)',
        lg: 'calc(100dvh - var(--top-bar-height) - 48px)'
      }}
      minH="80"
      mx="auto"
      mb="calc(-1 * var(--message-room))"
    >
      <PageHeader
        title="Chat"
        actions={
          messages.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleClear()}
              h={{ base: '11', lg: '9' }}
            >
              <Trash2 width="16" height="16" />
              Clear
            </Button>
          )
        }
      />

      <ChatMessages
        messages={messages}
        space={currentSpace}
        isWaiting={isWaiting}
        isUnanswered={isUnanswered}
        problem={problem}
        onRetry={retry}
        onSettle={settle}
      />

      <ChatInput isWaiting={isWaiting} onSend={send} />
    </VStack>
  );
}
