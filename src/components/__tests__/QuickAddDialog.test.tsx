import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type FormEventHandler } from 'react';
import type { Task } from '../../shared/types';
import { QuickAddDialog } from '../QuickAdd/QuickAddDialog';

vi.mock('../../contexts/SpaceContext', () => ({ useSpace: () => ({ currentSpace: 'personal' }) }));

const mockToast = vi.fn();
vi.mock('../../contexts/ToasterContext', () => ({ useToaster: () => ({ toast: mockToast }) }));

vi.mock('../Board/TaskDialog', () => ({
  TaskDialog: ({ task, onSubmit }: { task: Task; onSubmit: FormEventHandler }) => (
    <form aria-label="All options" onSubmit={onSubmit}>
      <input name="title" defaultValue={task.title} />
      <input name="columnId" defaultValue={task.columnId} />
      <input name="dueDate" defaultValue={task.dueDate} />
      <input name="link" defaultValue={task.link} />
      <button type="submit">Create Task</button>
    </form>
  )
}));

const mockCommand = vi.fn();
const mockCreate = vi.fn();
const mockBoards = vi.fn();
vi.mock('../../api/client', () => ({
  api: {
    api: {
      command: { post: (...args: unknown[]) => mockCommand(...args) },
      tasks: { post: (...args: unknown[]) => mockCreate(...args) },
      boards: { get: (...args: unknown[]) => mockBoards(...args) }
    }
  }
}));

const boards = [
  {
    id: 'b1',
    name: 'Lives',
    columnOrder: ['c1', 'c2'],
    columns: [
      { id: 'c2', name: 'Done' },
      { id: 'c1', name: 'To Do' }
    ]
  },
  { id: 'b2', name: 'Home', columnOrder: ['c3'], columns: [{ id: 'c3', name: 'To Do' }] }
];

const Harness = () => {
  const [open, setOpen] = useState(true);
  return <QuickAddDialog open={open} onOpenChange={setOpen} />;
};

const setup = async () => {
  const user = userEvent.setup({ pointerEventsCheck: 0 });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <Harness />
    </QueryClientProvider>
  );
  await waitFor(() => expect(screen.getByLabelText('Board and column')).toHaveValue('c1'));
  return { user, title: screen.getByLabelText('Task title') };
};

describe('QuickAddDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ now: new Date('2026-12-24T01:30:00Z'), toFake: ['Date'] });
    mockBoards.mockResolvedValue({ data: boards, error: null });
    mockCreate.mockResolvedValue({ data: { id: 't1' }, error: null });
  });

  afterEach(() => vi.useRealTimers());

  it('should save with Enter, due tomorrow at 9 in the latest board', async () => {
    const { user, title } = await setup();

    await user.type(title, 'Check the lockers{Enter}');

    await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1));
    expect(mockCreate).toHaveBeenCalledWith({
      title: 'Check the lockers',
      priority: undefined,
      columnId: 'c1',
      dueDate: '2026-12-25T00:00:00.000Z',
      space: 'personal'
    });
    expect(mockToast).toHaveBeenCalledWith('Task added to Lives, due Fri, Dec 25 09:00', {
      type: 'success'
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('should save the chosen due time, column and priority', async () => {
    const { user, title } = await setup();

    await user.type(title, 'Pay the rent');
    await user.click(screen.getByRole('button', { name: 'Tonight 8 PM' }));
    await user.selectOptions(screen.getByLabelText('Board and column'), 'c3');
    await user.selectOptions(screen.getByLabelText('Priority'), 'high');
    await user.click(screen.getByRole('button', { name: /^Add task/ }));

    await waitFor(() =>
      expect(mockCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          dueDate: '2026-12-24T11:00:00.000Z',
          columnId: 'c3',
          priority: 'high'
        })
      )
    );
  });

  it.each([
    ['2026-12-23T23:30:00Z', ['Today 9 AM', 'Tonight 8 PM'], '2026-12-24T00:00:00.000Z'],
    ['2026-12-24T01:30:00Z', ['Today', 'Tonight 8 PM'], '2026-12-23T15:00:00.000Z'],
    ['2026-12-24T12:30:00Z', ['Today'], '2026-12-23T15:00:00.000Z']
  ])('should never offer a time that has passed at %s', async (now, offered, dueDate) => {
    vi.setSystemTime(new Date(now));
    const { user, title } = await setup();

    const choices = screen.getAllByRole('button', { name: /^To(day|night)/ });
    expect(choices.map((choice) => choice.textContent)).toEqual(offered);
    await user.type(title, 'Still today');
    await user.click(choices[0]);
    await user.click(screen.getByRole('button', { name: /^Add task/ }));

    await waitFor(() =>
      expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({ dueDate }))
    );
  });

  it('should save without a date once the chosen due time is tapped again', async () => {
    const { user, title } = await setup();

    await user.type(title, 'Someday');
    await user.click(screen.getByRole('button', { name: 'Tomorrow 9 AM' }));
    await user.click(screen.getByRole('button', { name: /^Add task/ }));

    await waitFor(() =>
      expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({ dueDate: null }))
    );
  });

  it('should save a custom date without a time as an all-day task', async () => {
    const { user, title } = await setup();

    await user.type(title, 'New year');
    await user.click(screen.getByRole('button', { name: 'Custom' }));
    fireEvent.change(screen.getByLabelText('Due date'), { target: { value: '2027-01-01' } });
    fireEvent.change(screen.getByLabelText(/Due time/), { target: { value: '' } });
    await user.click(screen.getByRole('button', { name: /^Add task/ }));

    await waitFor(() =>
      expect(mockCreate).toHaveBeenCalledWith(
        expect.objectContaining({ dueDate: '2026-12-31T15:00:00.000Z' })
      )
    );
  });

  it('should keep the dialog and say why when saving fails', async () => {
    mockCreate.mockResolvedValue({
      data: null,
      error: { value: { error: 'Create a board first.' } }
    });
    const { user, title } = await setup();

    await user.type(title, 'Buy milk{Enter}');

    expect(await screen.findByRole('alert')).toHaveTextContent('Create a board first.');
    expect(title).toHaveValue('Buy milk');
    expect(screen.getByRole('button', { name: /^Add task/ })).toBeEnabled();
  });

  it('should not save twice while the first request runs', async () => {
    mockCreate.mockReturnValue(new Promise(() => {}));
    const { user, title } = await setup();

    await user.type(title, 'Once{Enter}{Enter}');

    expect(mockCreate).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: /Add task/ })).toBeDisabled();
  });

  it('should fill the fields from the text and save everything it found', async () => {
    mockCommand.mockResolvedValue({
      data: {
        action: 'create_task',
        data: {
          title: 'Check docs',
          deadline: '2026-12-28T06:00:00.000Z',
          priority: 'urgent',
          columnId: 'c3',
          labels: ['docs'],
          link: 'https://example.com'
        }
      },
      error: null
    });
    const { user, title } = await setup();

    await user.type(title, 'urgent check docs https://example.com monday 3pm');
    await user.click(screen.getByRole('button', { name: 'Fill from text' }));

    await waitFor(() => expect(title).toHaveValue('Check docs'));
    expect(screen.getByLabelText('Due date')).toHaveValue('2026-12-28');
    expect(screen.getByLabelText(/Due time/)).toHaveValue('15:00');
    expect(screen.getByText(/Also filled: link https:\/\/example.com · labels docs/)).toBeTruthy();

    await user.click(screen.getByRole('button', { name: /^Add task/ }));
    await waitFor(() =>
      expect(mockCreate).toHaveBeenCalledWith({
        title: 'Check docs',
        priority: 'urgent',
        columnId: 'c3',
        dueDate: '2026-12-28T06:00:00.000Z',
        labels: ['docs'],
        link: 'https://example.com',
        space: 'personal'
      })
    );
  });

  it('should change nothing when the text cannot be read', async () => {
    mockCommand.mockResolvedValue({
      data: { action: 'create_inbox_item', data: { title: 'Add task: hmm' }, understood: false },
      error: null
    });
    const { user, title } = await setup();

    await user.type(title, 'hmm');
    await user.click(screen.getByRole('button', { name: 'Fill from text' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Nothing was changed');
    expect(title).toHaveValue('hmm');
  });

  it('should say why the assistant stopped answering', async () => {
    const reason = 'The assistant answers 30 requests per minute. Try again in 20 seconds.';
    mockCommand.mockResolvedValue({ data: null, error: { status: 429, value: { error: reason } } });
    const { user, title } = await setup();

    await user.type(title, 'hmm');
    await user.click(screen.getByRole('button', { name: 'Fill from text' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(reason);
    expect(screen.getByRole('button', { name: 'Fill from text' })).toBeEnabled();
  });

  it('should not call a failed load an account without boards', async () => {
    mockBoards.mockResolvedValue({ data: null, error: { status: 500, value: {} } });
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <Harness />
      </QueryClientProvider>
    );

    expect(await screen.findByText('Boards could not be loaded')).toBeInTheDocument();
    expect(screen.queryByText('No board yet')).not.toBeInTheDocument();
  });

  it('should carry the entered values into all options and save from there', async () => {
    const { user, title } = await setup();

    await user.type(title, 'Plan the trip');
    await user.click(screen.getByRole('button', { name: 'More options' }));

    expect(await screen.findByRole('form', { name: 'All options' })).toBeTruthy();
    expect(screen.getByDisplayValue('Plan the trip')).toBeTruthy();
    await user.click(screen.getByText('Create Task'));

    await waitFor(() =>
      expect(mockCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Plan the trip',
          columnId: 'c1',
          dueDate: '2026-12-25T00:00:00.000Z',
          space: 'personal'
        })
      )
    );
  });
});
