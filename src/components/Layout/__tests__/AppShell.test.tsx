import { describe, it, expect, vi, beforeEach } from 'vitest';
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
vi.mock('../../Pomodoro/PomodoroTimer', () => ({ PomodoroTimer: () => null }));
vi.mock('../../CommandBar/CommandBar', () => ({
  CommandBar: ({ open }: OverlayProps) => (open ? <p>Command bar open</p> : null)
}));
vi.mock('../../QuickAdd/QuickAddDialog', () => ({
  QuickAddDialog: ({ open, onOpenChange }: OverlayProps) =>
    open ? <button onClick={() => onOpenChange(false)}>Close quick add</button> : null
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

  it('should put the space on the document so that dialogs keep its color', () => {
    expect(document.documentElement.dataset.space).toBe('work');

    fireEvent.click(screen.getAllByRole('button', { name: 'Personal' })[0]);

    expect(document.documentElement.dataset.space).toBe('personal');
  });
});
