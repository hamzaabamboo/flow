import { ArrowRight } from 'lucide-react';
import { useSpace } from '../../contexts/SpaceContext';
import { useBadgeCounts } from '../Layout/useBadgeCounts';
import { Button } from '../ui/button';

export function OtherSpaceLine() {
  const { currentSpace, setCurrentSpace } = useSpace();
  const otherSpace = currentSpace === 'work' ? 'personal' : 'work';
  const { agenda: count } = useBadgeCounts(otherSpace);

  if (!count) return null;

  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={() => setCurrentSpace(otherSpace)}
      justifyContent="flex-start"
      borderTopRadius="0"
      borderBottomRadius="l3"
      w="full"
      h={{ base: '11', md: '9' }}
      color="fg.muted"
      fontWeight="normal"
    >
      {count} more today in {otherSpace === 'work' ? 'Work' : 'Personal'}
      <ArrowRight width="16" height="16" aria-hidden />
    </Button>
  );
}
