import { Button } from '../ui/button';

interface ShowAllButtonProps {
  expanded: boolean;
  label: string;
  onToggle: () => void;
}

export function ShowAllButton({ expanded, label, onToggle }: ShowAllButtonProps) {
  return (
    <Button
      variant="ghost"
      size="sm"
      aria-expanded={expanded}
      onClick={onToggle}
      justifyContent="flex-start"
      borderTopRadius="0"
      borderBottomRadius="l3"
      w="full"
      h={{ base: '11', md: '9' }}
    >
      {expanded ? 'Show fewer' : label}
    </Button>
  );
}
