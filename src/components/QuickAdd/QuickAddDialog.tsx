import { useRef, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../../api/client';
import { useSpace } from '../../contexts/SpaceContext';
import { useToaster } from '../../contexts/ToasterContext';
import type { Task } from '../../shared/types';
import { TaskDialog } from '../Board/TaskDialog';
import { readTaskForm } from '../Board/taskForm';
import { Dialog } from '../ui/dialog';
import { QuickAddForm } from './QuickAddForm';
import { refreshAfterCapture } from './refreshAfterCapture';

const DIALOG_HANDOVER_MS = 100;

interface QuickAddDialogProps {
  open: boolean;
  dueDay?: string;
  onOpenChange: (open: boolean) => void;
  finalFocusEl?: () => HTMLElement | null;
}

export function QuickAddDialog({ open, dueDay, onOpenChange, finalFocusEl }: QuickAddDialogProps) {
  const [draft, setDraft] = useState<Task | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);
  const isSubmitting = useRef(false);
  const { currentSpace } = useSpace();
  const { toast } = useToaster();
  const queryClient = useQueryClient();

  const handleMoreOptions = (task: Task) => {
    onOpenChange(false);
    setTimeout(() => setDraft(task), DIALOG_HANDOVER_MS);
  };

  const handleTaskSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting.current) return;
    isSubmitting.current = true;
    setIsSaving(true);

    try {
      const values = readTaskForm(e.currentTarget);
      const { error } = await api.api.tasks.post({ ...values, space: currentSpace });
      if (error) throw new Error('Task creation failed');

      toast?.('Task added', { type: 'success' });
      void refreshAfterCapture(queryClient);
      setDraft(null);
    } catch (error) {
      console.error('Failed to create task:', error);
      toast?.('The task was not saved. Try again', { type: 'error' });
    } finally {
      isSubmitting.current = false;
      setIsSaving(false);
    }
  };

  return (
    <>
      <Dialog.Root
        open={open}
        onOpenChange={(details) => onOpenChange(details.open)}
        initialFocusEl={() => titleRef.current}
        finalFocusEl={finalFocusEl}
        lazyMount
        unmountOnExit
      >
        <Dialog.Backdrop />
        <Dialog.Positioner
          alignItems={{ base: 'flex-end', md: 'flex-start' }}
          pt={{ base: '0', md: '96px' }}
        >
          <Dialog.Content w={{ base: 'full', md: '640px' }} maxW={{ md: 'calc(100vw - 24px)' }}>
            <Dialog.Title srOnly>Add task</Dialog.Title>
            <QuickAddForm
              titleRef={titleRef}
              dueDay={dueDay}
              onClose={() => onOpenChange(false)}
              onMoreOptions={handleMoreOptions}
            />
          </Dialog.Content>
        </Dialog.Positioner>
      </Dialog.Root>

      {draft && (
        <TaskDialog
          open
          onOpenChange={(isOpen) => {
            if (!isOpen) setDraft(null);
          }}
          task={draft}
          onSubmit={(e) => void handleTaskSubmit(e)}
          mode="create"
          isSaving={isSaving}
          defaultColumnId={draft.columnId}
        />
      )}
    </>
  );
}
