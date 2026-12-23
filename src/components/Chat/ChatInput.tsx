import { useState, type KeyboardEvent } from 'react';
import { Circle, Mic, Send } from 'lucide-react';
import { HStack, VStack } from 'styled-system/jsx';
import { useVoiceInput } from '../CommandBar/useVoiceInput';
import { Button } from '../ui/button';
import { IconButton } from '../ui/icon-button';
import { Textarea } from '../ui/textarea';

const QUICK_PROMPTS = [
  'What is due today?',
  'What is overdue?',
  'What should I do first?',
  'What is due this week?'
];
const TEXT_LIMIT = 4000;

interface ChatInputProps {
  isWaiting: boolean;
  onSend: (text: string) => void;
}

export function ChatInput({ isWaiting, onSend }: ChatInputProps) {
  const [text, setText] = useState('');
  const { isListening, toggle } = useVoiceInput(setText);

  const submit = () => {
    if (isWaiting || !text.trim()) return;
    onSend(text);
    setText('');
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    submit();
  };

  return (
    <VStack gap="3" alignItems="stretch">
      <HStack gap="2" flexWrap="wrap">
        {QUICK_PROMPTS.map((prompt) => (
          <Button
            key={prompt}
            variant="outline"
            size="sm"
            onClick={() => onSend(prompt)}
            disabled={isWaiting}
            h={{ base: '11', lg: '8' }}
            px={{ base: '3', lg: '2.5' }}
            fontWeight="medium"
          >
            {prompt}
          </Button>
        ))}
      </HStack>
      <HStack gap="2" alignItems="flex-end">
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Ask or tell HamFlow something"
          aria-label="Message"
          rows={2}
          maxLength={TEXT_LIMIT}
          flex="1"
          fontSize={{ base: 'md', lg: 'sm' }}
          bg="bg.default"
          resize="none"
        />
        <IconButton
          onClick={toggle}
          variant={isListening ? 'solid' : 'outline'}
          colorPalette={isListening ? 'red' : undefined}
          aria-label={isListening ? 'Stop voice input' : 'Voice input'}
          w="11"
          h="11"
        >
          {isListening ? <Circle fill="currentColor" /> : <Mic />}
        </IconButton>
        <IconButton
          onClick={submit}
          variant="outline"
          disabled={isWaiting || !text.trim()}
          aria-label="Send"
          w="11"
          h="11"
        >
          <Send />
        </IconButton>
      </HStack>
    </VStack>
  );
}
