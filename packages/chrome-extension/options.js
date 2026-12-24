import { DEFAULT_SERVER, boards, settings } from './api.js';

const $ = (id) => document.getElementById(id);

function say(text, error = false) {
  $('message').textContent = text;
  $('message').classList.toggle('error', error);
}

async function allowed(server) {
  if (server === DEFAULT_SERVER) return true;
  const { protocol, hostname } = new URL(server);
  try {
    return await chrome.permissions.request({ origins: [`${protocol}//${hostname}/*`] });
  } catch {
    return false;
  }
}

$('form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const server = new URL($('server').value).origin;
  const token = $('token').value.trim();
  $('save').disabled = true;
  try {
    if (!(await allowed(server)))
      throw new Error('Only flow.ham-san.net and this computer can be used as the server.');
    say('Testing the connection');
    const found = (
      await Promise.all(['personal', 'work'].map((space) => boards(space, { server, token })))
    ).flat();
    await chrome.storage.local.set({ server, token });
    say(`Connected. ${found.length} boards found.`);
  } catch (error) {
    say(error.message, true);
  } finally {
    $('save').disabled = false;
  }
});

settings().then(({ server, token }) => {
  $('server').value = server;
  $('token').value = token;
});
