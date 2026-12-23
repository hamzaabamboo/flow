import { VStack } from 'styled-system/jsx';
import { Button } from '../ui/button';
import { Text } from '../ui/text';

const EXAMPLES = [
  'Add task: Deploy staging server',
  'Remind me to call dentist in 30 minutes',
  'Create note about meeting ideas',
  'Start pomodoro'
];
const RECENT_LIMIT = 3;

interface QuickCommandsProps {
  recent: string[];
  onRun: (command: string) => void;
}

interface CommandListProps extends Pick<QuickCommandsProps, 'onRun'> {
  commands: string[];
  color?: 'fg.muted';
}

function CommandList({ commands, color, onRun }: CommandListProps) {
  return (
    <VStack gap="2" alignItems="stretch">
      {commands.map((command) => (
        <Button
          key={command}
          variant="ghost"
          size="sm"
          onClick={() => onRun(command)}
          justifyContent="flex-start"
          color={color}
          fontSize="sm"
          fontWeight="normal"
        >
          {command}
        </Button>
      ))}
    </VStack>
  );
}

export function QuickCommands({ recent, onRun }: QuickCommandsProps) {
  return (
    <VStack gap="3" alignItems="stretch" p="6">
      <Text color="fg.muted" fontSize="sm" fontWeight="medium">
        💡 Quick Commands
      </Text>
      <CommandList commands={EXAMPLES} onRun={onRun} />
      {recent.length > 0 && (
        <>
          <Text mt="2" color="fg.muted" fontSize="sm" fontWeight="medium">
            📚 Recent Commands
          </Text>
          <CommandList commands={recent.slice(0, RECENT_LIMIT)} color="fg.muted" onRun={onRun} />
        </>
      )}
      <Text mt="2" color="fg.subtle" fontSize="xs">
        Tip: Press ↑↓ to navigate history • Esc to close
      </Text>
    </VStack>
  );
}
