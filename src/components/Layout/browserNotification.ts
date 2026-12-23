export async function showBrowserNotification(title: string, body: string, tag: string) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;

  const options: NotificationOptions = { body, tag, icon: '/pwa-192x192.png' };

  try {
    const registration =
      'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined;

    if (registration?.active) {
      await registration.showNotification(title, options);
      return;
    }

    const notification = new Notification(title, options);
    void notification;
  } catch (error) {
    console.warn('Notification failed:', error);
  }
}
