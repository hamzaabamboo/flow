import { useQuery } from '@tanstack/react-query';
import { useSpace, type Space } from '../../contexts/SpaceContext';
import type { BadgeCounts } from './navigation';

const NO_COUNTS: BadgeCounts = { inbox: 0, agenda: 0, tasks: 0 };

export function useBadgeCounts(space?: Space): BadgeCounts {
  const { currentSpace } = useSpace();
  const countedSpace = space ?? currentSpace;
  const { data = NO_COUNTS } = useQuery<BadgeCounts>({
    queryKey: ['stats', 'badges', countedSpace],
    queryFn: async () => {
      const response = await fetch(`/api/stats/badges?space=${countedSpace}`);
      if (!response.ok) throw new Error('Failed to fetch badge counts');
      return response.json();
    }
  });
  return data;
}
