import { X } from 'lucide-react';
import type { CreateToasterReturn } from '@ark-ui/react/toast';
import { css } from 'styled-system/css';
import { Button } from '../ui/button';
import { IconButton } from '../ui/icon-button';
import * as Toast from '../ui/styled/toast';

export function ToastContent({ toaster }: { toaster: CreateToasterReturn }) {
  return (
    <Toast.Toaster toaster={toaster} className={css({ mb: { base: '60px', lg: '0' } })}>
      {(toast) => {
        return (
          <Toast.Root>
            <Toast.Title>{toast.title}</Toast.Title>
            <Toast.Description>{toast.description}</Toast.Description>
            {toast.action && (
              <Toast.ActionTrigger asChild>
                <Button size="sm" variant="outline" minH={{ base: '11', lg: '9' }}>
                  {toast.action.label}
                </Button>
              </Toast.ActionTrigger>
            )}
            <Toast.CloseTrigger
              asChild
              top={{ base: '0', lg: '0.5' }}
              right={{ base: '0', lg: '0.5' }}
            >
              <IconButton size="sm" variant="ghost" aria-label="Close message">
                <X />
              </IconButton>
            </Toast.CloseTrigger>
          </Toast.Root>
        );
      }}
    </Toast.Toaster>
  );
}
