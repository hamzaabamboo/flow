import { useQuery } from '@tanstack/react-query';
import { useSpace } from '../../contexts/SpaceContext';
import type { BadgeCounts } from './navigation';

const NO_COUNTS: BadgeCounts = { inbox: 0, agenda: 0, tasks: 0 };

export function useBadgeCounts(): BadgeCounts {
  const { currentSpace } = useSpace();
  const { data = NO_COUNTS } = useQuery<BadgeCounts>({
    queryKey: ['stats', 'badges', currentSpace],
    queryFn: async () => {
      const response = await fetch(`/api/stats/badges?space=${currentSpace}`);
      if (!response.ok) throw new Error('Failed to fetch badge counts');
      return response.json();
    }
  });
  return data;
}
