export const DEFAULT_SERVER = 'https://flow.ham-san.net';
const TIMEOUT_MS = 15000;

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
  if (!response.ok) throw new Error(`HamFlow answered ${response.status}. Nothing was saved.`);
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

export const send = (item) => call(item.path, item.body);

export async function unsent() {
  const { queue = [] } = await chrome.storage.local.get('queue');
  return queue;
}

export async function keep(item) {
  await chrome.storage.local.set({
    queue: [...(await unsent()), { ...item, id: crypto.randomUUID() }]
  });
}

export async function resend() {
  const sent = new Set();
  for (const item of await unsent()) {
    try {
      await send(item);
      sent.add(item.id);
    } catch {
      // Stays in the queue
    }
  }
  // Read again: an item may have been added while the others were sent
  const left = (await unsent()).filter((item) => !sent.has(item.id));
  await chrome.storage.local.set({ queue: left });
  return { sent: sent.size, left: left.length };
}
