import { keep, newItem, send, settings } from './api.js';

const MENUS = [
  { id: 'page', title: 'Send page to HamFlow inbox', contexts: ['page'] },
  { id: 'selection', title: 'Send selection to HamFlow inbox', contexts: ['selection'] },
  { id: 'link', title: 'Send link to HamFlow inbox', contexts: ['link'] }
];
const BADGE_MS = 2500;

chrome.runtime.onInstalled.addListener(({ reason }) => {
  chrome.contextMenus.removeAll(() => MENUS.forEach((menu) => chrome.contextMenus.create(menu)));
  if (reason === 'install') chrome.runtime.openOptionsPage();
});

export function contentOf(info, tab) {
  if (info.menuItemId === 'link') return info.linkUrl;
  const source = [tab?.title, info.pageUrl ?? tab?.url].filter(Boolean).join(' ');
  return info.menuItemId === 'selection' ? `${info.selectionText.trim()} (${source})` : source;
}

async function badge(text, color) {
  await chrome.action.setBadgeBackgroundColor({ color });
  await chrome.action.setBadgeText({ text });
  setTimeout(() => chrome.action.setBadgeText({ text: '' }), BADGE_MS);
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const { target } = await settings();
  const item = newItem('/inbox', {
    content: contentOf(info, tab),
    space: target.space ?? 'personal'
  });
  try {
    await send(item);
    await badge('OK', '#15803d');
  } catch (error) {
    await keep(item, error);
    await badge('!', '#b91c1c');
  }
});
