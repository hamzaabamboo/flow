import {
  boards,
  keep,
  orderedColumns,
  resend,
  send,
  settings,
  startColumn,
  unsent
} from './api.js';

const $ = (id) => document.getElementById(id);
let page = { title: '', url: '', selection: '' };
let loaded = [];
let target = {};

const kind = () => document.querySelector('input[name="kind"]:checked').value;

function say(text, error = false) {
  $('message').textContent = text;
  $('message').classList.toggle('error', error);
}

function fill(select, items, chosen) {
  select.replaceChildren(
    ...items.map(({ id, name }) => new Option(name, id, false, id === chosen))
  );
}

function showColumns() {
  const board = loaded.find(({ id }) => id === $('board').value);
  const columns = board ? orderedColumns(board) : [];
  fill($('column'), columns, startColumn(columns, target.columnId)?.id);
  $('submit').disabled = kind() === 'task' && !columns.length;
}

async function showBoards() {
  $('task-fields').hidden = kind() === 'inbox';
  $('submit').disabled = false;
  if (kind() === 'inbox') return;
  $('submit').disabled = true;
  say('Loading boards');
  const space = $('space').value;
  try {
    const found = await boards(space);
    if (space !== $('space').value) return;
    loaded = found;
    fill($('board'), loaded, target.boardId);
    showColumns();
    say(
      loaded.length ? '' : 'No board in this space yet. Create one in HamFlow first.',
      !loaded.length
    );
  } catch (error) {
    say(error.message, true);
  }
}

function item() {
  const title = $('title').value.trim();
  const space = $('space').value;
  if (kind() === 'inbox') {
    return {
      path: '/inbox',
      body: { content: [title, page.url].filter(Boolean).join(' '), space }
    };
  }
  const due = $('due').value;
  return {
    path: '/tasks',
    body: {
      title,
      columnId: $('column').value,
      ...($('notes').value.trim() && { description: $('notes').value.trim() }),
      ...(page.url && { link: page.url }),
      ...(due && { dueDate: new Date(due).toISOString() }),
      ...($('priority').value && { priority: $('priority').value })
    }
  };
}

async function submit(event) {
  event.preventDefault();
  if (!$('title').value.trim()) return;
  const outgoing = item();
  $('submit').disabled = true;
  say('Sending');
  target = {
    kind: kind(),
    space: $('space').value,
    boardId: $('board').value || target.boardId,
    columnId: $('column').value || target.columnId
  };
  await chrome.storage.local.set({ target });
  try {
    await send(outgoing);
    say(
      kind() === 'inbox' ? 'Saved to your inbox' : `Added to ${$('board').selectedOptions[0].text}`
    );
    setTimeout(() => window.close(), 900);
  } catch (error) {
    await keep(outgoing);
    say(`${error.message} It is kept here so you can send it again.`, true);
    await showQueue();
  }
}

async function showQueue() {
  const count = (await unsent()).length;
  $('queue').hidden = !count;
  $('queue-text').textContent = `${count} not sent yet`;
}

async function readPage() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) return;
  page = {
    title: tab.title ?? '',
    url: /^https?:/.test(tab.url ?? '') ? tab.url : '',
    selection: ''
  };
  try {
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => getSelection().toString().trim()
    });
    page.selection = result?.result ?? '';
  } catch {
    page.selection = '';
  }
}

async function start() {
  const saved = await settings();
  target = saved.target;
  $('open-options').addEventListener('click', () => chrome.runtime.openOptionsPage());
  if (!saved.token) {
    $('setup').hidden = false;
    return;
  }
  await readPage();
  $('title').value = page.title;
  $('notes').value = page.selection;
  $('space').value = target.space ?? 'personal';
  document.querySelector(`input[name="kind"][value="${target.kind ?? 'inbox'}"]`).checked = true;
  $('form').hidden = false;
  $('form').addEventListener('submit', submit);
  $('board').addEventListener('change', showColumns);
  $('space').addEventListener('change', showBoards);
  document.querySelectorAll('input[name="kind"]').forEach((input) =>
    input.addEventListener('change', () => {
      say('');
      showBoards();
    })
  );
  $('retry').addEventListener('click', async () => {
    $('retry').disabled = true;
    const { sent, left } = await resend();
    $('retry').disabled = false;
    say(left ? `Sent ${sent}. ${left} still waiting.` : `Sent ${sent}.`, Boolean(left));
    await showQueue();
  });
  $('title').focus();
  $('title').select();
  await Promise.all([showQueue(), showBoards()]);
}

start();
