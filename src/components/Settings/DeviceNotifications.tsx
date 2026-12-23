import { useEffect, useState } from 'react';
import { BellRing } from 'lucide-react';
import { showBrowserNotification } from '../Layout/browserNotification';
import { Button } from '../ui/button';
import { SettingRow } from './SettingRow';

type Permission = NotificationPermission | 'unsupported';

const DESCRIPTIONS: Record<Permission, string> = {
  granted: 'On. Task reminders and finished focus sessions appear while HamFlow is open',
  default: 'Off. Your browser asks for permission when you turn this on',
  denied: 'Blocked. Allow notifications for this site in your browser settings',
  unsupported: 'This browser cannot show notifications'
};

const readPermission = (): Permission =>
  'Notification' in window ? Notification.permission : 'unsupported';

export function DeviceNotifications() {
  const [permission, setPermission] = useState<Permission>();

  useEffect(() => {
    const refresh = () => setPermission(readPermission());
    refresh();
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, []);

  const turnOn = async () => {
    await Notification.requestPermission();
    setPermission(readPermission());
  };
  const sendTest = () =>
    void showBrowserNotification('HamFlow', 'Notifications work on this device', 'test');

  return (
    <SettingRow
      title="Notifications on this device"
      description={<span role="status">{permission && DESCRIPTIONS[permission]}</span>}
    >
      {(permission === 'default' || permission === 'granted') && (
        <Button
          variant="outline"
          size="sm"
          h={{ base: '11', lg: '9' }}
          onClick={permission === 'default' ? () => void turnOn() : sendTest}
        >
          <BellRing width="16" height="16" />
          {permission === 'default' ? 'Turn on' : 'Send a test'}
        </Button>
      )}
    </SettingRow>
  );
}
