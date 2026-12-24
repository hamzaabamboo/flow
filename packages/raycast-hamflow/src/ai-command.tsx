import { useState, useEffect } from 'react';
import { Form, ActionPanel, Action, showToast, Toast, open, Icon, LaunchProps } from '@raycast/api';
import { api } from './lib/api';
import { captureColumn, sortedColumns } from './utils/destination';
import { getPreferences } from './utils/preferences';
import type { Board, CommandIntent, Space } from './lib/types';

interface AICommandArguments {
  command?: string;
}

const INBOX = 'inbox';

function AICommand(props: LaunchProps<{ arguments: AICommandArguments }>) {
  const { command: initialCommand = '' } = props.arguments;
  const [command, setCommand] = useState(initialCommand);
  const [isProcessing, setIsProcessing] = useState(false);
  const [parsedIntent, setParsedIntent] = useState<CommandIntent | null>(null);
  const [boards, setBoards] = useState<Board[]>([]);
  const [selectedBoardId, setSelectedBoardId] = useState<string>(INBOX);
  const [selectedColumnId, setSelectedColumnId] = useState<string>('');

  const prefs = getPreferences();
  const selectedBoard = boards.find((board) => board.id === selectedBoardId);

  useEffect(() => {
    if (parsedIntent?.action !== 'create_task') return;

    const fetchBoards = async () => {
      try {
        const spaces = await Promise.all([api.getBoards('work'), api.getBoards('personal')]);
        const allBoards = spaces.flat();
        setBoards(allBoards);
        setSelectedBoardId((current) =>
          allBoards.some(({ id }) => id === current) ? current : INBOX
        );
      } catch (error) {
        console.error('Failed to fetch boards:', error);
      }
    };
    fetchBoards();
  }, [parsedIntent]);

  const handleParse = async () => {
    if (!command.trim()) {
      await showToast({
        style: Toast.Style.Failure,
        title: 'Empty Command',
        message: 'Please enter a command'
      });
      return;
    }

    setIsProcessing(true);

    try {
      const intent = await api.sendCommand(command, 'auto');
      if (intent.action === 'list_tasks') {
        await open(`${prefs.serverUrl}${intent.data.path ?? '/'}`);
        return;
      }

      const { boardId, columnId } = intent.data as { boardId?: string; columnId?: string };
      setSelectedBoardId(boardId && columnId ? boardId : INBOX);
      setSelectedColumnId(boardId && columnId ? columnId : '');
      setParsedIntent(intent);

      await showToast({
        style: Toast.Style.Success,
        title: '✓ Parsed',
        message: intent.description
      });
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: 'Parse Error',
        message: error instanceof Error ? error.message : 'Unknown error'
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleExecute = async () => {
    if (!parsedIntent) return;

    setIsProcessing(true);

    try {
      const space =
        selectedBoard?.space ?? (parsedIntent.data.space as Space) ?? prefs.defaultSpace ?? 'work';
      const destination =
        selectedBoardId !== INBOX && selectedColumnId
          ? { boardId: selectedBoardId, columnId: selectedColumnId, directToBoard: true }
          : { boardId: undefined, columnId: undefined, directToBoard: false };
      const data =
        parsedIntent.action === 'create_task'
          ? { ...parsedIntent.data, ...destination }
          : parsedIntent.data;

      const result = await api.executeCommand(parsedIntent.action, data, space);
      const isCapture = ['create_task', 'create_inbox_item'].includes(parsedIntent.action);
      const board = boards.find(({ id }) => id === result.boardId);
      const url = `${prefs.serverUrl}/${result.boardId ? `board/${result.boardId}` : INBOX}`;

      await showToast({
        style: Toast.Style.Success,
        title: '✓ Done',
        message: isCapture
          ? `Added to ${result.boardId ? (board?.name ?? 'the board') : 'your inbox'}`
          : parsedIntent.description,
        ...(isCapture && {
          primaryAction: { title: 'Open in HamFlow', onAction: () => open(url) }
        })
      });

      setCommand('');
      handleReset();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: 'Execution Error',
        message: error instanceof Error ? error.message : 'Unknown error'
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReset = () => {
    setParsedIntent(null);
    setSelectedBoardId(INBOX);
    setSelectedColumnId('');
  };

  // Auto-parse if command was provided as argument
  useEffect(() => {
    if (initialCommand && initialCommand.trim() && !parsedIntent) {
      handleParse();
    }
  }, [initialCommand]);

  return (
    <Form
      isLoading={isProcessing}
      actions={
        <ActionPanel>
          {!parsedIntent ? (
            <Action title="Parse Command" icon={Icon.Wand} onAction={handleParse} />
          ) : (
            <>
              <Action title="Confirm & Execute" icon={Icon.Check} onAction={handleExecute} />
              <Action
                title="Edit Command"
                icon={Icon.Pencil}
                shortcut={{ modifiers: ['cmd'], key: 'e' }}
                onAction={handleReset}
              />
            </>
          )}
        </ActionPanel>
      }
    >
      {!parsedIntent ? (
        <>
          <Form.TextField
            id="command"
            title="Command"
            placeholder='e.g., "deploy staging tomorrow at 3pm"'
            value={command}
            onChange={setCommand}
            info="Use natural language to create tasks, reminders, or notes"
          />
          <Form.Description
            title="Examples"
            text={`• "fix auth bug tomorrow"\n• "remind me to call dentist in 30 minutes"\n• "buy groceries"\n• "deploy staging server high priority"`}
          />
        </>
      ) : (
        <>
          <Form.Description title="✓ Command Parsed" text={command} />
          <Form.Separator />
          <Form.Description title="Action" text={parsedIntent.action} />
          <Form.Description title="Result" text={parsedIntent.description} />

          {parsedIntent.data.title && (
            <Form.Description title="Task Title" text={parsedIntent.data.title as string} />
          )}
          {parsedIntent.data.priority && (
            <Form.Description
              title="Priority"
              text={(parsedIntent.data.priority as string).toUpperCase()}
            />
          )}
          {parsedIntent.data.deadline && (
            <Form.Description
              title="Due Date"
              text={new Date(parsedIntent.data.deadline as string).toLocaleString()}
            />
          )}

          {/* Destination picker for create_task */}
          {parsedIntent.action === 'create_task' && boards.length > 0 && (
            <>
              <Form.Separator />
              <Form.Dropdown
                id="board"
                title="Destination"
                value={selectedBoardId}
                onChange={(newBoardId) => {
                  setSelectedBoardId(newBoardId);
                  const board = boards.find((b) => b.id === newBoardId);
                  setSelectedColumnId(captureColumn(board)?.id ?? '');
                }}
              >
                <Form.Dropdown.Item value={INBOX} title="📥 Inbox" />
                {boards.map((board) => (
                  <Form.Dropdown.Item
                    key={board.id}
                    value={board.id}
                    title={`${board.space === 'work' ? '💼' : '🏠'} ${board.name}`}
                  />
                ))}
              </Form.Dropdown>

              {selectedBoard && (
                <Form.Dropdown
                  id="column"
                  title="Column"
                  value={selectedColumnId}
                  onChange={setSelectedColumnId}
                >
                  {sortedColumns(selectedBoard).map((column) => (
                    <Form.Dropdown.Item key={column.id} value={column.id} title={column.name} />
                  ))}
                </Form.Dropdown>
              )}
            </>
          )}
        </>
      )}
    </Form>
  );
}

export default AICommand;
