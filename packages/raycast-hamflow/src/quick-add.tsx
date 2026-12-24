import { useState, useEffect } from 'react';
import {
  Form,
  ActionPanel,
  Action,
  showToast,
  Toast,
  popToRoot,
  open,
  Icon,
  LaunchProps
} from '@raycast/api';
import { api } from './lib/api';
import { captureColumn, sortedColumns } from './utils/destination';
import { getPreferences } from './utils/preferences';
import type { Board, Space } from './lib/types';

interface QuickAddArguments {
  title?: string;
}

const TIME_PATTERN = /^([01]?\d|2[0-3]):([0-5]\d)$/;

function resolveDueDate(dueDate: Date | null, dueTime: string): string | undefined {
  const time = dueTime.trim();
  const match = TIME_PATTERN.exec(time);
  if (time && !match) throw new Error('Due time must look like 14:30');
  if (!dueDate && !match) return undefined;

  const due = new Date(dueDate ?? Date.now());
  if (match) due.setHours(Number(match[1]), Number(match[2]), 0, 0);
  else if (Form.DatePicker.isFullDay(dueDate)) due.setHours(9, 0, 0, 0);
  return due.toISOString();
}

function QuickAddTask(props: LaunchProps<{ arguments: QuickAddArguments }>) {
  const { title: initialTitle = '' } = props.arguments;
  const [title, setTitle] = useState(initialTitle);
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState<Date | null>(null);
  const [dueTime, setDueTime] = useState('');
  const [priority, setPriority] = useState<string>('medium');
  const prefs = getPreferences();
  const [space, setSpace] = useState<Space>(prefs.defaultSpace ?? 'work');
  const [boards, setBoards] = useState<Board[]>([]);
  const [selectedBoardId, setSelectedBoardId] = useState<string>('');
  const [selectedColumnId, setSelectedColumnId] = useState<string>('');
  const [isLoading, setIsLoading] = useState(false);

  const selectBoard = (board?: Board) => {
    setSelectedBoardId(board?.id ?? '');
    setSelectedColumnId(captureColumn(board)?.id ?? '');
  };

  useEffect(() => {
    let isCurrent = true;
    setBoards([]);
    selectBoard(undefined);

    const fetchBoards = async () => {
      try {
        const boardsData = await api.getBoards(space);
        if (!isCurrent) return;
        setBoards(boardsData);
        selectBoard(boardsData[0]);
      } catch (error) {
        console.error('Failed to fetch boards:', error);
      }
    };
    fetchBoards();

    return () => {
      isCurrent = false;
    };
  }, [space]);

  const createTask = async () => {
    if (!title.trim()) {
      await showToast({
        style: Toast.Style.Failure,
        title: 'Title Required',
        message: 'Please enter a task title'
      });
      return false;
    }

    setIsLoading(true);

    try {
      const columnId = selectedColumnId || captureColumn((await api.getBoards(space))[0])?.id;
      if (!columnId) throw new Error(`No board in your ${space} space`);

      const task = await api.createTask({
        title: title.trim(),
        description: description.trim() || undefined,
        dueDate: resolveDueDate(dueDate, dueTime),
        priority: priority === 'none' ? undefined : priority,
        columnId
      });

      await showToast({
        style: Toast.Style.Success,
        title: 'Task Created',
        message: `"${task.title}" added`
      });
      return true;
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: 'Error',
        message: error instanceof Error ? error.message : 'Failed to create task'
      });
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = async () => {
    if (await createTask()) await popToRoot();
  };

  const handleCreateAndAddAnother = async () => {
    if (!(await createTask())) return;

    setTitle('');
    setDescription('');
    setDueDate(null);
    setDueTime('');
    setPriority('medium');
  };

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Task" icon={Icon.Check} onSubmit={handleSubmit} />
          <Action
            title="Create & Add Another"
            icon={Icon.Plus}
            shortcut={{ modifiers: ['cmd'], key: 'n' }}
            onAction={handleCreateAndAddAnother}
          />
          <Action
            title="Open HamFlow"
            icon={Icon.Globe}
            shortcut={{ modifiers: ['cmd'], key: 'o' }}
            onAction={() => open(prefs.serverUrl)}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="title"
        title="Title"
        placeholder="Enter task title"
        value={title}
        onChange={setTitle}
      />

      <Form.TextArea
        id="description"
        title="Description"
        placeholder="Add more details (optional)"
        value={description}
        onChange={setDescription}
      />

      <Form.Separator />

      <Form.Dropdown
        id="space"
        title="Space"
        value={space}
        onChange={(newSpace) => setSpace(newSpace as Space)}
      >
        <Form.Dropdown.Item value="work" title="💼 Work" />
        <Form.Dropdown.Item value="personal" title="🏠 Personal" />
      </Form.Dropdown>

      {boards.length > 0 && (
        <>
          <Form.Dropdown
            id="board"
            title="Board"
            value={selectedBoardId}
            onChange={(newBoardId) => selectBoard(boards.find((b) => b.id === newBoardId))}
          >
            {boards.map((board) => (
              <Form.Dropdown.Item key={board.id} value={board.id} title={board.name} />
            ))}
          </Form.Dropdown>

          {selectedColumnId && (
            <Form.Dropdown
              id="column"
              title="Column"
              value={selectedColumnId}
              onChange={setSelectedColumnId}
            >
              {sortedColumns(boards.find((b) => b.id === selectedBoardId)).map((column) => (
                <Form.Dropdown.Item key={column.id} value={column.id} title={column.name} />
              ))}
            </Form.Dropdown>
          )}
        </>
      )}

      <Form.Separator />

      <Form.DatePicker id="dueDate" title="Due Date" value={dueDate} onChange={setDueDate} />

      <Form.TextField
        id="dueTime"
        title="Due Time"
        placeholder="HH:MM (e.g., 14:30)"
        value={dueTime}
        onChange={setDueTime}
        info="24-hour format (e.g., 09:00, 14:30). Overrides the time in Due Date, or means today."
      />

      <Form.Dropdown id="priority" title="Priority" value={priority} onChange={setPriority}>
        <Form.Dropdown.Item value="none" title="None" />
        <Form.Dropdown.Item value="low" title="🟢 Low" />
        <Form.Dropdown.Item value="medium" title="🟡 Medium" />
        <Form.Dropdown.Item value="high" title="🟠 High" />
        <Form.Dropdown.Item value="urgent" title="🔴 Urgent" />
      </Form.Dropdown>
    </Form>
  );
}

export default QuickAddTask;
