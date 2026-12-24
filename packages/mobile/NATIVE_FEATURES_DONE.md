# Native Features

Nothing here has been checked on a phone since the last change. Build the app and run the quick tests below before relying on it.

## In the build

### 1. App Share Target (Android)
- Sharing text or a link from another app opens Quick Add with that text
- `plugins/withAndroidShareTarget.js` registers `android-share/ShareReceiverActivity.kt`, which opens `hamflow://quick-add?text=...&title=...`

### 2. Quick Actions (Android)
- Long press the app icon for New Task, Command, Today's Agenda and Habits
- Implementation: `src/hooks/useQuickActions.ts`

### 3. Links
- `hamflow://quick-add?text=...&title=...&url=...`
- `hamflow://command?text=...`
- `hamflow://agenda`, `hamflow://tasks`, `hamflow://habits`, `hamflow://boards`
- `hamflow://task/<id>`
- Mapping: `app/+native-intent.ts`

## Not in the build

### Agenda Widget (Android)
The widget is no longer registered in `app.json`, because it showed "No tasks for today" whatever the agenda held. Before it can return:
- the app has to store a HamFlow API token and the server address in the `hamflow_prefs` shared preferences; nothing writes them today
- `AgendaWidgetProvider.kt` has to call `/api/calendar/events`; `/api/calendar` does not exist
- the list needs `setPendingIntentTemplate`, otherwise tapping a task does nothing
- the refresh interval has to be 30 minutes or more, the shortest Android allows

## To Build & Test

```bash
# Generate native code
npx expo prebuild --clean

# Build and run on Android
bun run android

# Or with expo
npx expo run:android
```

## Testing

See `docs/NATIVE_BUILD_GUIDE.md` for full testing instructions.

### Quick Tests:
1. **Share Target**: Share a page from Chrome to HamFlow; Quick Add opens with the title and link
2. **Quick Actions**: Long press the app icon and pick a shortcut, with the app closed and with it open
3. **Links**: `adb shell am start -d "hamflow://quick-add?text=Test"`
