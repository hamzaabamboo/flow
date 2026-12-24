interface BrowserNotificationOptions {
  requireInteraction?: boolean;
}

const findServiceWorker = async () =>
  'serviceWorker' in navigator ? navigator.serviceWorker.getRegistration() : undefined;

export async function showBrowserNotification(
  title: string,
  body: string,
  tag: string,
  { requireInteraction = false }: BrowserNotificationOptions = {}
) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;

  const options: NotificationOptions = { body, tag, icon: '/pwa-192x192.png', requireInteraction };

  try {
    // Phones show notifications from the service worker only. public/notification-click.js opens the app
    const registration = await findServiceWorker();
    if (registration?.active) {
      await registration.showNotification(title, options);
      return;
    }

    const notification = new Notification(title, options);
    notification.addEventListener('click', () => {
      window.focus();
      notification.close();
    });
  } catch (error) {
    console.warn('Notification failed:', error);
  }
}
