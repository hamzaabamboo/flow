import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { ReactNode } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SpaceProvider } from '../../../contexts/SpaceContext';
import { openQuickAdd } from '../../QuickAdd/openQuickAdd';
import { AppShell } from '../AppShell';

interface OverlayProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

vi.mock('vike-react/usePageContext', () => ({
  usePageContext: () => ({ urlPathname: '/chat' })
}));
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { email: 'owner@example.com' }, logout: vi.fn() })
}));
vi.mock('../../../hooks/useWebSocket', () => ({ useWebSocket: vi.fn() }));
vi.mock('../ColorModeToggle', () => ({ ColorModeToggle: () => null }));
vi.mock('../NotificationDropdown', () => ({ NotificationDropdown: () => null }));
vi.mock('../../Pomodoro', () => ({
  TimerProvider: ({ children }: { children: ReactNode }) => children,
  useTimer: () => ({ display: '24:10', isRunning: true }),
  TimerPanel: () => <p>Timer controls</p>
}));
vi.mock('../../CommandBar/CommandBar', () => ({
  CommandBar: ({ open }: OverlayProps) => (open ? <p>Command bar open</p> : null)
}));
vi.mock('../../QuickAdd/QuickAddDialog', () => ({
  QuickAddDialog: ({ open, dueDay, onOpenChange }: OverlayProps & { dueDay?: string }) =>
    open ? (
      <button data-due={dueDay} onClick={() => onOpenChange(false)}>
        Close quick add
      </button>
    ) : null
}));

const bottomBar = () => screen.getAllByRole('navigation', { name: 'Main' }).at(-1)!;

describe('AppShell', () => {
  beforeEach(() => {
    localStorage.clear();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SpaceProvider>
          <AppShell>Page</AppShell>
        </SpaceProvider>
      </QueryClientProvider>
    );
  });

  it('should open Quick Add from the bar, the keyboard and a page', async () => {
    const closeAgain = async () => {
      fireEvent.click(await screen.findByText('Close quick add'));
      expect(screen.queryByText('Close quick add')).toBeNull();
    };

    fireEvent.click(within(bottomBar()).getByRole('button', { name: 'Add task' }));
    await closeAgain();
    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: /^Add task/ }));
    await closeAgain();
    fireEvent.keyDown(window, { key: 'n', ctrlKey: true });
    await closeAgain();
    act(() => openQuickAdd());
    await closeAgain();
  });

  it('should keep Quick Add and its text when the command bar is called', async () => {
    act(() => openQuickAdd('2026-12-30'));
    expect(await screen.findByText('Close quick add')).toHaveAttribute('data-due', '2026-12-30');
    fireEvent.keyDown(window, { key: 'k', metaKey: true });
    expect(screen.getByText('Close quick add')).toBeInTheDocument();
    expect(screen.queryByText('Command bar open')).toBeNull();
  });

  it('should reach the other pages and tools from More', async () => {
    const more = within(bottomBar()).getByRole('button', { name: 'More' });
    expect(more).toHaveAttribute('data-current', 'true');

    fireEvent.click(more);
    const sheet = within(await screen.findByRole('dialog'));
    const hrefs = sheet.getAllByRole('link').map((link) => link.getAttribute('href'));
    expect(hrefs).toEqual(['/tasks', '/chat', '/habits', '/analytics', '/settings']);

    fireEvent.click(sheet.getByRole('button', { name: /^Command/ }));
    expect(await screen.findByText('Command bar open')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('should open the timer from More and from the running time in the top bar', async () => {
    fireEvent.click(within(bottomBar()).getByRole('button', { name: 'More' }));
    const more = within(await screen.findByRole('dialog', { name: 'More' }));
    fireEvent.click(more.getByRole('button', { name: 'Timer 24:10' }));

    const timer = within(await screen.findByRole('dialog', { name: 'Focus timer' }));
    expect(timer.getByText('Timer controls')).toBeInTheDocument();
    fireEvent.click(timer.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByText('Timer controls')).toBeNull());

    fireEvent.click(screen.getByRole('button', { name: 'Timer, 24:10 left' }));
    expect(await screen.findByText('Timer controls')).toBeInTheDocument();
  });

  it('should give the focus back to More after closing the timer it opened', async () => {
    const more = within(bottomBar()).getByRole('button', { name: 'More' });
    fireEvent.click(more);
    const sheet = within(await screen.findByRole('dialog', { name: 'More' }));
    fireEvent.click(sheet.getByRole('button', { name: 'Timer 24:10' }));

    const timer = within(await screen.findByRole('dialog', { name: 'Focus timer' }));
    await waitFor(() => expect(timer.getByRole('button', { name: 'Close' })).toHaveFocus());
    fireEvent.click(timer.getByRole('button', { name: 'Close' }));

    await waitFor(() => expect(more).toHaveFocus());
  });

  it('should give the focus back to the running time that opened the timer', async () => {
    const running = screen.getByRole('button', { name: 'Timer, 24:10 left' });
    running.focus();
    fireEvent.click(running);

    const timer = within(await screen.findByRole('dialog', { name: 'Focus timer' }));
    await waitFor(() => expect(timer.getByRole('button', { name: 'Close' })).toHaveFocus());
    fireEvent.click(timer.getByRole('button', { name: 'Close' }));

    await waitFor(() => expect(running).toHaveFocus());
  });

  it('should put the space on the document so that dialogs keep its color', () => {
    expect(document.documentElement.dataset.space).toBe('work');

    fireEvent.click(screen.getAllByRole('button', { name: 'Personal' })[0]);

    expect(document.documentElement.dataset.space).toBe('personal');
  });
});
