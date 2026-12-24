export const DEFAULT_SERVER = 'https://flow.ham-san.net';
const TIMEOUT_MS = 15000;
const TRY_LATER = new Set([408, 425, 429]);

export async function settings() {
  const saved = await chrome.storage.local.get({ server: DEFAULT_SERVER, token: '', target: {} });
  return { ...saved, server: saved.server.replace(/\/+$/, '') };
}

export async function call(path, body, override) {
  const { server, token } = override ?? (await settings());
  if (!token) throw new Error('Add your API token in the settings first.');
  let response;
  try {
    response = await fetch(`${server}/api${path}`, {
      method: body ? 'POST' : 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body && { 'Content-Type': 'application/json' })
      },
      body: body && JSON.stringify(body),
      credentials: 'omit',
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
  } catch {
    throw new Error(`Could not reach ${new URL(server).host}. Check your connection.`);
  }
  if (response.status === 401)
    throw new Error('HamFlow refused the token. Create a new one in Settings.');
  if (!response.ok) {
    const error = new Error(`HamFlow answered ${response.status}. Nothing was saved.`);
    error.refused = response.status < 500 && !TRY_LATER.has(response.status);
    throw error;
  }
  return response.json();
}

export const boards = (space, override) => call(`/boards?space=${space}`, null, override);

export function orderedColumns(board) {
  const rank = new Map((board.columnOrder ?? []).map((id, index) => [id, index]));
  return [...(board.columns ?? [])].sort(
    (a, b) => (rank.get(a.id) ?? a.position ?? 0) - (rank.get(b.id) ?? b.position ?? 0)
  );
}

export function startColumn(columns, saved) {
  return (
    columns.find((column) => column.id === saved) ??
    columns.find((column) => /^(to ?do|inbox)$/i.test(column.name)) ??
    columns[0]
  );
}

// The server saves an ID only once, so an item can be sent again after a lost answer
export const newItem = (path, body) => ({ id: crypto.randomUUID(), path, body });

export const send = ({ id, path, body }) => call(path, { ...body, id });

export async function unsent() {
  const { queue = [] } = await chrome.storage.local.get('queue');
  return queue;
}

// The popup and the background worker share the queue, so every change waits for the one before
const changeQueue = (change) =>
  navigator.locks.request('queue', async () =>
    chrome.storage.local.set({ queue: change(await unsent()) })
  );

const refusal = (error) => (error.refused ? { refused: error.message } : {});

export const keep = (item, error) =>
  changeQueue((queue) => [...queue, { ...item, ...refusal(error) }]);

export const discard = (id) => changeQueue((queue) => queue.filter((item) => item.id !== id));

const markRefused = (id, error) =>
  changeQueue((queue) =>
    queue.map((item) => (item.id === id ? { ...item, ...refusal(error) } : item))
  );

export const resend = () =>
  navigator.locks.request('resend', async () => {
    let sent = 0;
    for (const item of await unsent()) {
      try {
        await send(item);
        await discard(item.id);
        sent += 1;
      } catch (error) {
        await markRefused(item.id, error);
      }
    }
    return { sent, left: (await unsent()).length };
  });
