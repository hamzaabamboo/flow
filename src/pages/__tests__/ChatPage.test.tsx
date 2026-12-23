import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ChatPage from '../chat/+Page';

// oxlint-disable-next-line no-unassigned-import
import '@testing-library/jest-dom';

const mocks = vi.hoisted(() => ({
  space: 'work',
  chat: vi.fn(),
  execute: vi.fn(),
  navigate: vi.fn(),
  confirm: vi.fn(),
  toast: vi.fn()
}));

vi.mock('vike/client/router', () => ({ navigate: mocks.navigate }));
vi.mock('../../contexts/SpaceContext', () => ({
  useSpace: () => ({ currentSpace: mocks.space })
}));
vi.mock('../../contexts/ToasterContext', () => ({ useToaster: () => ({ toast: mocks.toast }) }));
vi.mock('../../utils/useDialogs', () => ({ useDialogs: () => ({ confirm: mocks.confirm }) }));
vi.mock('../../api/client', () => ({
  api: { api: { chat: { post: mocks.chat }, command: { execute: { post: mocks.execute } } } }
}));

const answer = (reply: string, suggestion: unknown = null) => ({
  data: { reply, suggestion },
  error: null
});
const completion = {
  action: 'complete_task',
  data: { taskId: 'task-1', title: 'Fix login' },
  description: 'Complete "Fix login" (Engineering → To Do)'
};

describe('ChatPage', () => {
  const user = userEvent.setup();
  const page = () => (
    <QueryClientProvider client={new QueryClient()}>
      <ChatPage />
    </QueryClientProvider>
  );
  const ask = (text: string) =>
    user.type(screen.getByRole('textbox', { name: 'Message' }), `${text}{Enter}`);

  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
    mocks.space = 'work';
    mocks.chat.mockResolvedValue(answer('Fix login is due today.'));
    mocks.execute.mockResolvedValue({ data: { success: true, data: {} }, error: null });
  });

  it('should answer a quick prompt', async () => {
    render(page());

    await user.click(screen.getByRole('button', { name: 'What is due today?' }));

    expect(await screen.findByText('Fix login is due today.')).toBeInTheDocument();
    expect(mocks.chat).toHaveBeenCalledWith({
      message: 'What is due today?',
      space: 'work',
      history: []
    });
  });

  it('should run a suggested action only after it is confirmed', async () => {
    mocks.chat.mockResolvedValue(answer('Shall I complete it?', completion));
    render(page());

    await ask('login is fixed');
    const confirm = await screen.findByRole('button', { name: 'Confirm' });
    expect(mocks.execute).not.toHaveBeenCalled();
    await user.click(confirm);

    expect(await screen.findByText('Confirmed')).toBeInTheDocument();
    expect(mocks.execute).toHaveBeenCalledExactlyOnceWith({
      action: 'complete_task',
      data: completion.data,
      space: 'work'
    });
    expect(screen.queryByRole('button', { name: 'Confirm' })).not.toBeInTheDocument();

    await ask('thanks');
    await waitFor(() => expect(mocks.chat).toHaveBeenCalledTimes(2));
    expect(mocks.chat.mock.calls[1][0].history[1].content).toContain('confirmed and done');
  });

  it('should run nothing when a suggestion is dismissed', async () => {
    mocks.chat.mockResolvedValue(answer('Shall I complete it?', completion));
    render(page());

    await ask('login is fixed');
    await user.click(await screen.findByRole('button', { name: 'Dismiss' }));

    expect(screen.getByText('Dismissed')).toBeInTheDocument();
    expect(mocks.execute).not.toHaveBeenCalled();
  });

  it('should keep the suggestion open when the action fails', async () => {
    mocks.chat.mockResolvedValue(answer('Shall I complete it?', completion));
    mocks.execute.mockResolvedValue({ data: null, error: { value: { error: 'Task not found' } } });
    render(page());

    await ask('login is fixed');
    await user.click(await screen.findByRole('button', { name: 'Confirm' }));

    await waitFor(() =>
      expect(mocks.toast).toHaveBeenCalledWith('Task not found', { type: 'error' })
    );
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeEnabled();
  });

  it('should keep one conversation per space, also after a reload', async () => {
    const view = render(page());
    await ask('What is open?');
    await screen.findByText('Fix login is due today.');

    mocks.space = 'personal';
    view.rerender(page());
    expect(screen.queryByText('What is open?')).not.toBeInTheDocument();

    view.unmount();
    mocks.space = 'work';
    render(page());
    expect(await screen.findByText('What is open?')).toBeInTheDocument();
    expect(screen.getByText('Fix login is due today.')).toBeInTheDocument();
  });

  it('should put a late answer in the space that asked', async () => {
    const { promise, resolve } = Promise.withResolvers();
    mocks.chat.mockReturnValue(promise);
    const client = new QueryClient();
    const stable = () => (
      <QueryClientProvider client={client}>
        <ChatPage />
      </QueryClientProvider>
    );
    const view = render(stable());
    await ask('What is open?');

    mocks.space = 'personal';
    view.rerender(stable());
    resolve(answer('Work answer'));
    await waitFor(() => expect(localStorage.getItem('hamflow-chat')).toContain('Work answer'));
    expect(screen.queryByText('Work answer')).not.toBeInTheDocument();

    mocks.space = 'work';
    view.rerender(stable());
    expect(screen.getByText('Work answer')).toBeInTheDocument();
  });

  it('should offer to try again when no answer arrives', async () => {
    mocks.chat.mockResolvedValueOnce({ data: null, error: { status: 502 } });
    render(page());

    await ask('What is open?');
    await user.click(await screen.findByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('Fix login is due today.')).toBeInTheDocument();
    expect(screen.getAllByText('What is open?')).toHaveLength(1);
    expect(mocks.chat.mock.calls[1][0].history).toEqual([]);
  });

  it('should say why when the allowance for the assistant is used up', async () => {
    const limit = 'The assistant answers 30 requests per minute. Try again in 20 seconds.';
    mocks.chat
      .mockResolvedValueOnce({ data: null, error: { status: 429, value: { error: limit } } })
      .mockResolvedValueOnce({ data: null, error: { status: 502 } });
    render(page());

    await ask('What is open?');
    expect(await screen.findByText(limit)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No answer arrived.')).toBeInTheDocument();
    expect(screen.queryByText(limit)).toBeNull();
  });

  it('should clear the conversation after asking', async () => {
    mocks.confirm.mockResolvedValue(true);
    render(page());
    await ask('What is open?');
    await screen.findByText('Fix login is due today.');

    await user.click(screen.getByRole('button', { name: 'Clear' }));

    await waitFor(() => expect(screen.queryByText('What is open?')).not.toBeInTheDocument());
    expect(localStorage.getItem('hamflow-chat')).toBe('{"work":[],"personal":[]}');
  });
});
