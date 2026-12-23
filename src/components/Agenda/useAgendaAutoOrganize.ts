import { useState } from 'react';
import { useSpace } from '../../contexts/SpaceContext';
import { useToaster } from '../../contexts/ToasterContext';
import type { AutoOrganizeResponse, AutoOrganizeSuggestion } from '../../shared/types/autoOrganize';
import { useApplyAutoOrganize, useAutoOrganize } from '../AutoOrganize/useAutoOrganize';
import type { AgendaViewMode } from './agendaEvents';
import { agendaRange } from './useAgendaQueries';

export function useAgendaAutoOrganize(selectedDate: string, viewMode: AgendaViewMode) {
  const { currentSpace } = useSpace();
  const { toast } = useToaster();
  const suggest = useAutoOrganize();
  const apply = useApplyAutoOrganize();
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<AutoOrganizeResponse | null>(null);

  const organize = async () => {
    const { start, end } = agendaRange(selectedDate, viewMode);
    try {
      setResult(await suggest.mutateAsync({ space: currentSpace, startDate: start, endDate: end }));
      setOpen(true);
    } catch (error) {
      console.error('Auto organize error:', error);
      toast?.('Failed to generate suggestions. Please try again.', { type: 'error' });
    }
  };

  const applySuggestions = async (suggestions: AutoOrganizeSuggestion[]) => {
    try {
      const { applied, failed } = await apply.mutateAsync(suggestions);
      setOpen(false);
      toast?.(`Successfully organized ${applied} tasks${failed > 0 ? `. ${failed} failed.` : ''}`, {
        type: failed > 0 ? 'warning' : 'success'
      });
    } catch (error) {
      console.error('Apply auto organize error:', error);
      toast?.('Failed to apply changes. Please try again.', { type: 'error' });
    }
  };

  return {
    organize,
    isOrganizing: suggest.isPending,
    dialog: {
      open,
      onOpenChange: setOpen,
      suggestions: result?.suggestions ?? [],
      summary: result?.summary ?? '',
      totalTasksAnalyzed: result?.totalTasksAnalyzed ?? 0,
      onApply: applySuggestions,
      isApplying: apply.isPending
    }
  };
}
