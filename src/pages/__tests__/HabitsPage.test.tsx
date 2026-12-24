import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import HabitsPage from '../habits/+Page';
import { SpaceContext } from '../../contexts/SpaceContext';
import { mockApi, getMockFn, getMockRoute } from '../../test/mocks/api';

// Mock API using shared mocks
vi.mock('../../api/client', async () => {
  const mocks = await import('../../test/mocks/api');
  return {
    api: mocks.mockApi
  };
});

const confirmMock = vi.fn();

vi.mock('../../utils/useDialogs', () => ({
  useDialogs: () => ({ confirm: confirmMock })
}));

const mockSpaceContext = {
  currentSpace: 'personal' as const,
  setCurrentSpace: vi.fn(),
  toggleSpace: vi.fn()
};

// Helper to wrap component with necessary providers
const renderWithProviders = (ui: React.ReactElement) => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false
      }
    }
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <SpaceContext.Provider value={mockSpaceContext}>{ui}</SpaceContext.Provider>
    </QueryClientProvider>
  );
};

describe('HabitsPage', () => {
  const mockHabits = [
    {
      id: 'h1',
      name: 'Morning Run',
      description: 'Run 5km',
      frequency: 'daily',
      active: true,
      currentStreak: 5,
      totalCompletions: 20,
      completionRate: 85,
      space: 'personal',
      color: '#3b82f6'
    },
    {
      id: 'h2',
      name: 'Read Books',
      frequency: 'weekly',
      targetDays: [1, 3, 5],
      active: true,
      currentStreak: 1,
      totalCompletions: 10,
      completionRate: 60,
      space: 'personal'
    }
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    confirmMock.mockResolvedValue(true);

    const habitsRoute = getMockRoute(mockApi.api.habits);
    habitsRoute.get.mockResolvedValue({ data: mockHabits, error: null });

    getMockFn(habitsRoute).mockImplementation(() => ({
      patch: vi.fn().mockResolvedValue({ data: {}, error: null }),
      delete: vi.fn().mockResolvedValue({ data: {}, error: null })
    }));
  });

  it('should render habits and stats', async () => {
    renderWithProviders(<HabitsPage />);

    expect(await screen.findByText('Morning Run')).toBeInTheDocument();
    expect(screen.getByText('Read Books')).toBeInTheDocument();

    // Check summary stats
    expect(screen.getByText('Active Habits')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
    expect(screen.getByText('3 days')).toBeInTheDocument();

    expect(screen.getByText(/20 times/i)).toBeInTheDocument();
    expect(screen.getByText(/85%/)).toBeInTheDocument();
    expect(screen.getByText('5 days')).toBeInTheDocument();
    expect(screen.getByText('1 day')).toBeInTheDocument();
  });

  it('should leave paused habits out of the summary', async () => {
    getMockRoute(mockApi.api.habits).get.mockResolvedValue({
      data: [mockHabits[0], { ...mockHabits[1], active: false }],
      error: null
    });

    renderWithProviders(<HabitsPage />);

    const label = await screen.findByText('Active Habits');
    expect(label.parentElement).toHaveTextContent('Active Habits1');
    expect(screen.getByText('Weekly Habits').parentElement).toHaveTextContent('Weekly Habits0');
  });

  it('should mark a paused habit and name the habit on each button', async () => {
    getMockRoute(mockApi.api.habits).get.mockResolvedValue({
      data: [mockHabits[0], { ...mockHabits[1], active: false }],
      error: null
    });

    renderWithProviders(<HabitsPage />);

    expect(await screen.findByRole('button', { name: 'Disable habit Morning Run' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Enable habit Read Books' })).toBeVisible();
    expect(screen.getAllByText('Paused')).toHaveLength(1);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(document.title).toBe('Habits · HamFlow');
  });

  it('should load the habits again after a failed load', async () => {
    const user = userEvent.setup();
    getMockRoute(mockApi.api.habits).get.mockResolvedValueOnce({
      data: null,
      error: { status: 502 }
    });

    renderWithProviders(<HabitsPage />);
    await user.click(await screen.findByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('Morning Run')).toBeInTheDocument();
  });

  it('should say when habits cannot be loaded', async () => {
    getMockRoute(mockApi.api.habits).get.mockResolvedValue({ data: null, error: { status: 502 } });

    renderWithProviders(<HabitsPage />);

    expect(await screen.findByText('Could not load your habits.')).toBeInTheDocument();
    expect(screen.queryByText('No habits yet')).not.toBeInTheDocument();
  });

  it('should open create dialog and create a daily habit', async () => {
    const user = userEvent.setup();
    const habitsRoute = getMockRoute(mockApi.api.habits);

    renderWithProviders(<HabitsPage />);

    const newBtn = screen.getByRole('button', { name: /New Habit/i });
    await user.click(newBtn);

    expect(screen.getByText('Create Habit')).toBeInTheDocument();

    const nameInput = screen.getByLabelText(/Name/i);
    await user.type(nameInput, 'New Habit Name');

    const descInput = screen.getByLabelText(/Description/i);
    await user.type(descInput, 'New Habit Description');

    const submitBtn = screen.getByRole('button', { name: 'Create' });
    await user.click(submitBtn);

    expect(habitsRoute.post).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'New Habit Name',
        frequency: 'daily',
        space: 'personal'
      })
    );
  });

  it('should handle weekly habit creation with day selection', async () => {
    const user = userEvent.setup();
    renderWithProviders(<HabitsPage />);

    await user.click(screen.getByRole('button', { name: /New Habit/i }));

    await user.type(screen.getByLabelText(/Name/i), 'Weekly Habit');

    await user.click(screen.getByRole('button', { name: 'Weekly' }));

    await user.click(screen.getByRole('button', { name: 'Mon' }));
    await user.click(screen.getByRole('button', { name: 'Wed' }));

    const submitBtn = screen.getByRole('button', { name: 'Create' });
    await user.click(submitBtn);

    expect(mockApi.api.habits.post).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Weekly Habit',
        frequency: 'weekly',
        targetDays: [1, 3]
      })
    );
  });

  it('should toggle habit active status', async () => {
    const user = userEvent.setup();
    const patchMock = vi.fn().mockResolvedValue({ data: {}, error: null });

    getMockFn(mockApi.api.habits).mockImplementation(() => ({ patch: patchMock }));

    renderWithProviders(<HabitsPage />);
    await screen.findByText('Morning Run');

    const powerBtn = screen.getAllByLabelText(/Disable habit/i)[0];
    await user.click(powerBtn);

    expect(patchMock).toHaveBeenCalledWith(expect.objectContaining({ active: false }));
  });

  it('should delete a habit', async () => {
    const user = userEvent.setup();
    const deleteMock = vi.fn().mockResolvedValue({ data: {}, error: null });

    getMockFn(mockApi.api.habits).mockImplementation(() => ({ delete: deleteMock }));

    renderWithProviders(<HabitsPage />);
    await screen.findByText('Morning Run');

    const trashBtn = screen.getAllByLabelText(/Delete habit/i)[0];
    await user.click(trashBtn);

    expect(deleteMock).toHaveBeenCalled();
  });

  it('should keep a habit when the delete is not confirmed', async () => {
    const user = userEvent.setup();
    const deleteMock = vi.fn();
    confirmMock.mockResolvedValue(false);
    getMockFn(mockApi.api.habits).mockImplementation(() => ({ delete: deleteMock }));

    renderWithProviders(<HabitsPage />);
    await screen.findByText('Morning Run');
    await user.click(screen.getAllByLabelText(/Delete habit/i)[0]);

    expect(confirmMock).toHaveBeenCalled();
    expect(deleteMock).not.toHaveBeenCalled();
  });

  it('should open edit dialog and update habit', async () => {
    const user = userEvent.setup();
    const patchMock = vi.fn().mockResolvedValue({ data: {}, error: null });

    getMockFn(mockApi.api.habits).mockImplementation(() => ({ patch: patchMock }));

    renderWithProviders(<HabitsPage />);

    await waitFor(() => expect(screen.getByText('Morning Run')).toBeInTheDocument());

    const editBtns = screen.getAllByLabelText(/^Edit habit/);
    await user.click(editBtns[0]);

    expect(screen.getByText('Edit Habit')).toBeInTheDocument();

    const nameInput = screen.getByLabelText(/Name/i);
    await user.clear(nameInput);
    await user.type(nameInput, 'Updated Name');

    await user.click(screen.getByRole('button', { name: 'Update' }));

    expect(patchMock).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Updated Name'
      })
    );
  });

  it('should show empty state when no habits', async () => {
    getMockRoute(mockApi.api.habits).get.mockResolvedValue({ data: [], error: null });

    renderWithProviders(<HabitsPage />);

    expect(await screen.findByText('No habits yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create Habit' })).toBeInTheDocument();
  });
});
