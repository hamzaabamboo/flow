interface BrowserNotificationOptions {
  requireInteraction?: boolean;
}

export async function showBrowserNotification(
  title: string,
  body: string,
  tag: string,
  { requireInteraction = false }: BrowserNotificationOptions = {}
) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;

  const options: NotificationOptions = { body, tag, icon: '/pwa-192x192.png', requireInteraction };

  try {
    const notification = new Notification(title, options);
    notification.addEventListener('click', () => {
      window.focus();
      notification.close();
    });
  } catch {
    // Android allows notifications from the service worker only
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      await registration?.showNotification(title, options);
    } catch (error) {
      console.warn('Notification failed:', error);
    }
  }
}
