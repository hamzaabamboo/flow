import { act, render, screen, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, Mock } from 'vitest';
import { userEvent } from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import SettingsPage from '../settings/+Page';
import { SpaceContext, SpaceContextType } from '../../contexts/SpaceContext';
import { ColorModeProvider } from '../../contexts/ColorModeContext';
import { ToasterContext } from '../../contexts/ToasterContext';
import { api } from '../../api/client';
import { asMock } from '../../test/mocks/api';

// Mock API client
vi.mock('../../api/client', () => ({
  api: {
    api: {
      settings: {
        get: vi.fn(),
        patch: vi.fn(),
        'test-summary': {
          post: vi.fn()
        },
        export: {
          get: vi.fn()
        }
      },
      notes: {
        collections: {
          get: vi.fn()
        }
      },
      calendar: {
        'feed-url': {
          get: vi.fn()
        }
      },
      'api-tokens': vi.fn(),
      'external-calendars': vi.fn()
    }
  }
}));

const confirmMock = vi.fn();

vi.mock('../../utils/useDialogs', () => ({
  useDialogs: () => ({ confirm: confirmMock })
}));

interface MockEndpoint extends Mock {
  get?: Mock;
  post?: Mock;
  patch?: Mock;
  delete?: Mock;
}

// Setup chained mocks
const mockApiTokensDelete = vi.fn();
const mockApiTokensPost = vi.fn();
const mockApiTokensGet = vi.fn();
asMock<MockEndpoint>(api.api['api-tokens']).get = mockApiTokensGet;
asMock<MockEndpoint>(api.api['api-tokens']).post = mockApiTokensPost;
asMock<MockEndpoint>(api.api['api-tokens']).mockImplementation(() => ({
  delete: mockApiTokensDelete
}));

const mockExternalCalendarsPatch = vi.fn();
const mockExternalCalendarsDelete = vi.fn();
const mockExternalCalendarsPost = vi.fn();
const mockExternalCalendarsGet = vi.fn();
asMock<MockEndpoint>(api.api['external-calendars']).get = mockExternalCalendarsGet;
asMock<MockEndpoint>(api.api['external-calendars']).post = mockExternalCalendarsPost;
asMock<MockEndpoint>(api.api['external-calendars']).mockImplementation(() => ({
  patch: mockExternalCalendarsPatch,
  delete: mockExternalCalendarsDelete
}));

const mockSpaceContext: SpaceContextType = {
  currentSpace: 'work',
  setCurrentSpace: vi.fn(),
  toggleSpace: vi.fn()
};

const mockToasterContext = {
  toast: vi.fn()
};

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: false }
  }
});

const renderWithProviders = (ui: React.ReactElement) => {
  return render(
    <QueryClientProvider client={queryClient}>
      <SpaceContext.Provider value={mockSpaceContext}>
        <ColorModeProvider>
          <ToasterContext.Provider value={mockToasterContext}>{ui}</ToasterContext.Provider>
        </ColorModeProvider>
      </SpaceContext.Provider>
    </QueryClientProvider>
  );
};

const mockSettings = {
  theme: 'light',
  defaultSpace: 'work',
  pomodoroSettings: {
    workDuration: 25,
    shortBreakDuration: 5,
    longBreakDuration: 15,
    sessionsBeforeLongBreak: 4
  },
  notifications: {
    enabled: true,
    reminders: true,
    pomodoroComplete: true,
    taskDue: true,
    morningSummary: true,
    eveningSummary: true,
    summarySpaces: ['work']
  },
  integrations: {
    hambot: true,
    github: false,
    slack: false
  },
  outlineApiUrl: 'http://outline.test',
  outlineApiKey: 'test-key',
  outlineCollectionId: 'coll-1'
};

describe('SettingsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    queryClient.clear();
    localStorage.clear();
    confirmMock.mockResolvedValue(true);

    // Default mock responses
    asMock(api.api.settings.get).mockResolvedValue({ data: mockSettings, error: null });
    asMock(api.api.notes.collections.get).mockResolvedValue({
      data: { data: [{ id: 'coll-1', name: 'Collection 1' }] },
      error: null
    });
    asMock(api.api.calendar['feed-url'].get).mockResolvedValue({
      data: { url: 'http://cal.feed' },
      error: null
    });
    mockApiTokensGet.mockResolvedValue({ data: [], error: null });
    mockExternalCalendarsGet.mockResolvedValue({ data: [], error: null });
  });

  it('should render loading state initially', () => {
    asMock(api.api.settings.get).mockImplementation(() => new Promise(() => {}));
    renderWithProviders(<SettingsPage />);
    expect(screen.getByText(/Loading settings.../i)).toBeInTheDocument();
  });

  it('should render settings content', async () => {
    renderWithProviders(<SettingsPage />);
    expect(await screen.findByText('Notifications')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Settings');
    expect(screen.getByText('Calendar Integration')).toBeInTheDocument();
    expect(screen.getByText('External Calendars')).toBeInTheDocument();
    expect(screen.getByText('API Tokens')).toBeInTheDocument();
    expect(screen.getByText('Outline Integration')).toBeInTheDocument();
  });

  it('should handle API token creation', async () => {
    const user = userEvent.setup();
    mockApiTokensPost.mockResolvedValue({ data: { token: 'new-test-token' }, error: null });

    renderWithProviders(<SettingsPage />);
    await screen.findByText('API Tokens');

    await user.click(screen.getByRole('button', { name: /Create Token/i }));

    // The dialog should be open now
    const dialog = await screen.findByRole('dialog');
    const input = within(dialog).getByPlaceholderText(/My Raycast Extension/i);
    await user.type(input, 'New Token Name');

    await user.click(within(dialog).getByRole('button', { name: 'Create Token' }));

    expect(mockApiTokensPost).toHaveBeenCalledWith({ name: 'New Token Name' });
    expect(await screen.findByText('Your new API token')).toBeInTheDocument();
    expect(screen.getByDisplayValue('new-test-token')).toBeInTheDocument();
  });

  it('should handle external calendar addition', async () => {
    const user = userEvent.setup();
    mockExternalCalendarsPost.mockResolvedValue({ data: { id: 'cal-1' }, error: null });

    renderWithProviders(<SettingsPage />);
    await screen.findByText('External Calendars');

    await user.click(screen.getByRole('button', { name: /Add Calendar/i }));

    // Find the Add dialog specifically (the one with Title "Add External Calendar")
    const dialogs = await screen.findAllByRole('dialog');
    const addDialog = dialogs.find((d) => within(d).queryByText('Add External Calendar'));

    if (!addDialog) throw new Error('Add dialog not found');

    await user.type(within(addDialog).getByPlaceholderText(/Work Calendar/i), 'My Calendar');
    await user.type(
      within(addDialog).getByPlaceholderText(/https:\/\/calendar\.google\.com/i),
      'http://test.com/cal.ics'
    );

    await user.click(within(addDialog).getByRole('button', { name: 'Add Calendar' }));

    expect(mockExternalCalendarsPost).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'My Calendar',
        icalUrl: 'http://test.com/cal.ics'
      })
    );
  });

  it('should list and delete external calendar', async () => {
    const user = userEvent.setup();
    const mockCals = [
      {
        id: 'cal-1',
        name: 'Work Cal',
        icalUrl: 'http://url',
        enabled: true,
        space: 'work',
        color: 'blue'
      }
    ];
    mockExternalCalendarsGet.mockResolvedValue({ data: mockCals, error: null });
    mockExternalCalendarsDelete.mockResolvedValue({ data: {}, error: null });

    renderWithProviders(<SettingsPage />);

    expect(await screen.findByText('Work Cal')).toBeInTheDocument();

    // The trash button is in the row with 'Work Cal'
    const buttons = screen.getAllByRole('button');
    const trashBtn = buttons.find((b) => b.innerHTML.includes('lucide-trash-2'));

    if (trashBtn) {
      await user.click(trashBtn);
      expect(mockExternalCalendarsDelete).toHaveBeenCalled();
    } else {
      throw new Error('Trash button not found');
    }
  });

  it('should save Outline settings', async () => {
    const user = userEvent.setup();
    asMock(api.api.settings.patch).mockResolvedValue({ data: {}, error: null });

    renderWithProviders(<SettingsPage />);
    await screen.findByText('Outline Integration');

    const urlInput = screen.getByPlaceholderText(/https:\/\/app\.getoutline\.com/i);
    const keyInput = screen.getByPlaceholderText(/Enter your Outline API key/i);

    await user.clear(urlInput);
    await user.type(urlInput, 'http://new-outline.com');
    await user.clear(keyInput);
    await user.type(keyInput, 'new-key');

    await user.click(screen.getByRole('button', { name: /Save Outline Settings/i }));

    expect(api.api.settings.patch).toHaveBeenCalledWith(
      expect.objectContaining({
        outlineApiUrl: 'http://new-outline.com',
        outlineApiKey: 'new-key'
      })
    );
  });

  it('should toggle evening summary and summary spaces', async () => {
    const user = userEvent.setup();
    asMock(api.api.settings.patch).mockResolvedValue({ data: {}, error: null });

    renderWithProviders(<SettingsPage />);
    await screen.findByText('Daily Summaries (HamBot)');

    await user.click(screen.getByRole('checkbox', { name: 'Evening summary' }));
    expect(api.api.settings.patch).toHaveBeenCalledWith(
      expect.objectContaining({
        notifications: expect.objectContaining({ eveningSummary: false })
      })
    );

    // Toggle Personal space
    const personalBtn = screen.getByRole('button', { name: /Personal/i });
    await user.click(personalBtn);
    expect(api.api.settings.patch).toHaveBeenCalledWith(
      expect.objectContaining({
        notifications: expect.objectContaining({ summarySpaces: ['work', 'personal'] })
      })
    );
  });

  it('should turn on notifications for this device and send a test', async () => {
    const user = userEvent.setup();
    const shown = vi.fn(function () {
      return new EventTarget();
    });
    const browser = Object.assign(shown, {
      permission: 'default',
      requestPermission: vi.fn(async () => {
        browser.permission = 'granted';
      })
    });
    vi.stubGlobal('Notification', browser);
    renderWithProviders(<SettingsPage />);

    await user.click(await screen.findByRole('button', { name: 'Turn on' }));
    await user.click(await screen.findByRole('button', { name: 'Send a test' }));

    expect(browser.requestPermission).toHaveBeenCalledTimes(1);
    expect(shown).toHaveBeenCalledWith('HamFlow', expect.objectContaining({ tag: 'test' }));

    browser.permission = 'denied';
    act(() => void window.dispatchEvent(new Event('focus')));
    expect(await screen.findByText(/^Blocked/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Send a test' })).toBeNull();
    vi.unstubAllGlobals();
  });

  it('should test HamBot summaries', async () => {
    const user = userEvent.setup();
    const testSummaryPost = asMock(api.api.settings['test-summary'].post);
    testSummaryPost.mockResolvedValue({ data: { message: 'Sent!' }, error: null });

    renderWithProviders(<SettingsPage />);
    await screen.findByText('Daily Summaries (HamBot)');

    await user.click(screen.getByRole('button', { name: /Morning/i }));
    expect(testSummaryPost).toHaveBeenCalledWith(expect.objectContaining({ type: 'morning' }));

    await user.click(screen.getByRole('button', { name: /Evening/i }));
    expect(testSummaryPost).toHaveBeenCalledWith(expect.objectContaining({ type: 'evening' }));
  });

  it('should handle external calendar editing', async () => {
    const user = userEvent.setup();
    const mockCal = {
      id: 'cal-1',
      name: 'Work Cal',
      icalUrl: 'http://url',
      enabled: true,
      space: 'work',
      color: 'blue'
    };
    mockExternalCalendarsGet.mockResolvedValue({ data: [mockCal], error: null });
    mockExternalCalendarsPatch.mockResolvedValue({ data: {}, error: null });

    renderWithProviders(<SettingsPage />);
    await screen.findByText('Work Cal');

    // Find edit button (pencil icon)
    const editBtn = screen
      .getAllByRole('button')
      .find((b) => b.innerHTML.includes('lucide-pencil'));
    await user.click(editBtn!);

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Edit External Calendar')).toBeInTheDocument();

    const nameInput = within(dialog).getByDisplayValue('Work Cal');
    await user.clear(nameInput);
    await user.type(nameInput, 'New Name');

    await user.click(within(dialog).getByRole('button', { name: 'Update Calendar' }));

    expect(mockExternalCalendarsPatch).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'New Name'
      })
    );
  });

  it('should reset Outline settings', async () => {
    const user = userEvent.setup();
    renderWithProviders(<SettingsPage />);
    await screen.findByText('Outline Integration');

    const urlInput = screen.getByPlaceholderText(/https:\/\/app\.getoutline\.com/i);
    await user.type(urlInput, 'something random');

    const resetBtn = screen.getByRole('button', { name: 'Reset' });
    await user.click(resetBtn);

    expect(urlInput).toHaveValue(mockSettings.outlineApiUrl);
  });

  it('should keep the Outline fields filled when the page is opened again', async () => {
    const first = renderWithProviders(<SettingsPage />);
    await screen.findByText('Outline Integration');
    first.unmount();

    renderWithProviders(<SettingsPage />);

    expect(screen.getByLabelText('Outline API URL')).toHaveValue(mockSettings.outlineApiUrl);
    expect(screen.getByLabelText('API Key')).toHaveValue(mockSettings.outlineApiKey);
  });

  it('should name what was copied', async () => {
    const user = userEvent.setup();
    mockApiTokensPost.mockResolvedValue({ data: { token: 'new-test-token' }, error: null });
    renderWithProviders(<SettingsPage />);
    await screen.findByText('API Tokens');

    await user.click(screen.getByRole('button', { name: /Create Token/i }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Token Name'), 'Raycast');
    await user.click(within(dialog).getByRole('button', { name: 'Create Token' }));
    const token = await screen.findByDisplayValue('new-test-token');
    await user.click(within(token.parentElement!).getByText('Copy'));

    expect(await navigator.clipboard.readText()).toBe('new-test-token');
    expect(mockToasterContext.toast).toHaveBeenCalledWith(
      'API token copied to clipboard',
      expect.anything()
    );
  });

  it('should show and change the theme this device uses', async () => {
    const user = userEvent.setup();
    localStorage.setItem('color-mode', '"dark"');
    renderWithProviders(<SettingsPage />);

    expect(await screen.findByRole('button', { name: 'Dark' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await user.click(screen.getByRole('button', { name: 'Light' }));

    expect(screen.getByRole('button', { name: 'Light' })).toHaveAttribute('aria-pressed', 'true');
    expect(localStorage.getItem('color-mode')).toBe('"light"');
  });

  it('should list only the shortcuts the app handles', async () => {
    renderWithProviders(<SettingsPage />);
    await screen.findByText('Keyboard Shortcuts');

    expect(screen.getByText('⌘K or Ctrl+K')).toBeInTheDocument();
    expect(screen.getByText('Ctrl+N')).toBeInTheDocument();
    expect(screen.queryByText('⌘⇧A')).not.toBeInTheDocument();
    expect(screen.queryByText('⌘/')).not.toBeInTheDocument();
  });

  it('should load the saved settings again when a change could not be saved', async () => {
    const user = userEvent.setup();
    asMock(api.api.settings.patch).mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      return { data: null, error: { status: 500 } };
    });
    asMock(api.api.settings.get).mockImplementation(async () => ({
      data: structuredClone(mockSettings),
      error: null
    }));
    renderWithProviders(<SettingsPage />);
    await screen.findByText('Daily Summaries (HamBot)');

    await user.click(screen.getByRole('checkbox', { name: 'Evening summary' }));

    await waitFor(() => expect(api.api.settings.get).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(screen.getByRole('checkbox', { name: 'Evening summary' })).toBeChecked()
    );
  });

  it('should offer a retry when the settings cannot be loaded', async () => {
    const user = userEvent.setup();
    asMock(api.api.settings.get).mockResolvedValueOnce({ data: null, error: { status: 502 } });
    renderWithProviders(<SettingsPage />);

    await user.click(await screen.findByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('Notifications')).toBeInTheDocument();
  });

  it('should name every switch and flip it before the server answers', async () => {
    const user = userEvent.setup();
    asMock(api.api.settings.patch).mockImplementation(() => new Promise(() => {}));
    renderWithProviders(<SettingsPage />);

    await user.click(await screen.findByRole('checkbox', { name: 'Morning summary' }));

    expect(screen.getByRole('checkbox', { name: 'Morning summary' })).not.toBeChecked();
    expect(api.api.settings.patch).toHaveBeenCalledWith({
      notifications: { ...mockSettings.notifications, morningSummary: false }
    });
    expect(mockSettings.notifications.morningSummary).toBe(true);
  });

  it('should keep one summary space chosen', async () => {
    const user = userEvent.setup();
    renderWithProviders(<SettingsPage />);

    await user.click(await screen.findByRole('button', { name: 'Work' }));

    expect(api.api.settings.patch).not.toHaveBeenCalled();
  });

  it('should keep a calendar when the delete is not confirmed', async () => {
    const user = userEvent.setup();
    confirmMock.mockResolvedValue(false);
    mockExternalCalendarsGet.mockResolvedValue({
      data: [
        { id: 'c1', name: 'Team', icalUrl: 'http://u', enabled: true, space: 'work', color: 'red' }
      ],
      error: null
    });
    renderWithProviders(<SettingsPage />);

    await user.click(await screen.findByRole('button', { name: 'Delete calendar Team' }));

    expect(confirmMock).toHaveBeenCalled();
    expect(mockExternalCalendarsDelete).not.toHaveBeenCalled();
    expect(screen.getByRole('checkbox', { name: 'Team' })).toBeChecked();
  });

  it('should ask before it deletes an API token', async () => {
    const user = userEvent.setup();
    mockApiTokensDelete.mockResolvedValue({ data: {}, error: null });
    mockApiTokensGet.mockResolvedValue({
      data: [{ id: 't1', name: 'Raycast', createdAt: '2026-12-01T00:00:00Z', lastUsedAt: null }],
      error: null
    });
    renderWithProviders(<SettingsPage />);

    await user.click(await screen.findByRole('button', { name: 'Delete token Raycast' }));

    expect(confirmMock).toHaveBeenCalled();
    await waitFor(() => expect(mockApiTokensDelete).toHaveBeenCalled());
  });

  it('should say when calendars and tokens cannot be loaded', async () => {
    mockExternalCalendarsGet.mockResolvedValue({ data: null, error: { status: 502 } });
    mockApiTokensGet.mockResolvedValue({ data: null, error: { status: 502 } });
    renderWithProviders(<SettingsPage />);

    expect(await screen.findByText('Could not load your calendars.')).toBeInTheDocument();
    expect(await screen.findByText('Could not load your API tokens.')).toBeInTheDocument();
    expect(screen.queryByText('No external calendars added yet.')).not.toBeInTheDocument();
  });

  it('should download the export as a JSON file', async () => {
    const user = userEvent.setup();
    const exported = { exportDate: '2026-12-24T00:00:00.000Z', data: { tasks: [{ id: 't1' }] } };
    asMock(api.api.settings.export.get).mockResolvedValue({ data: exported, error: null });
    const createUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:export');
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    renderWithProviders(<SettingsPage />);

    await user.click(await screen.findByRole('button', { name: 'Export' }));

    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    const file = createUrl.mock.calls[0][0] as Blob;
    expect(JSON.parse(await file.text())).toEqual(exported);
    createUrl.mockRestore();
    click.mockRestore();
  });

  it('should say when the export fails', async () => {
    const user = userEvent.setup();
    asMock(api.api.settings.export.get).mockResolvedValue({ data: null, error: { status: 500 } });
    renderWithProviders(<SettingsPage />);

    await user.click(await screen.findByRole('button', { name: 'Export' }));

    await waitFor(() =>
      expect(mockToasterContext.toast).toHaveBeenCalledWith(
        'Could not export your data. Try again.',
        expect.anything()
      )
    );
  });

  it('should not call a failed load an Outline without collections', async () => {
    asMock(api.api.notes.collections.get).mockResolvedValue({
      data: null,
      error: { status: 500 }
    });
    renderWithProviders(<SettingsPage />);

    expect(await screen.findByText('Could not load your collections.')).toBeInTheDocument();
    expect(screen.queryByText(/No collections found/)).not.toBeInTheDocument();
  });

  it('should switch a setting by its title', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    renderWithProviders(<SettingsPage />);

    await user.click(await screen.findByText('Morning summary'));

    await waitFor(() =>
      expect(api.api.settings.patch).toHaveBeenCalledWith({
        notifications: { ...mockSettings.notifications, morningSummary: false }
      })
    );
  });
});
