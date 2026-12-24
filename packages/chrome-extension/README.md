# Send to HamFlow

Chrome extension that sends the current page, a link or selected text to the HamFlow inbox or to a board. No build step.

## Install

1. Open `chrome://extensions` and turn on Developer mode.
2. Choose "Load unpacked" and select this folder.
3. The settings page opens. Create an API token in HamFlow (Settings, API Tokens), paste it and choose "Test and save".

## Use

- Toolbar button or `Alt+Shift+H`: edit the title, choose Inbox or Task, then send. The last space, board and column are remembered.
- Right click on a page, a selection or a link: sends it to the inbox at once. The badge shows `OK`, or `!` when it could not be sent.
- Anything that could not be sent is kept in the browser. Open the popup and choose "Send again". Sending an item again does not save it twice.
- An item that HamFlow refuses, for example because its column is gone, is listed in the popup with the reason and can be discarded there.

The token is stored with `chrome.storage.local`, so it is not synced to other browsers. For local development set the server to `http://localhost:3000`; Chrome asks for permission once.
