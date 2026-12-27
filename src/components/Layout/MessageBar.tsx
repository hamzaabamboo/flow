import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { css } from 'styled-system/css';
import { Box } from 'styled-system/jsx';
import { describeMessage, getDuration, type Message } from '../../contexts/messages';
import { Button } from '../ui/button';
import { IconButton } from '../ui/icon-button';
import { Text } from '../ui/text';

const bar = css({
  display: 'flex',
  zIndex: 'toast',
  position: 'fixed',
  right: { base: '2', lg: '4' },
  bottom: { base: 'calc(69px + env(safe-area-inset-bottom))', lg: '4' },
  left: { base: '2', lg: 'auto' },
  gap: '1',
  alignItems: 'center',
  borderColor: 'border.default',
  borderRadius: 'l3',
  borderWidth: '1px',
  w: { lg: 'sm' },
  minH: '14',
  py: '1',
  pr: '1',
  pl: '3.5',
  bg: 'bg.default',
  boxShadow: 'lg',
  // An open dialog blocks taps on everything beside it
  pointerEvents: 'auto',
  // An open sheet, dialog or menu needs the lower part of a phone screen for its own buttons
  'body:has(:is([role=dialog],[role=alertdialog],[role=menu],[role=listbox])[data-state=open], [data-bottom-input]) &':
    {
      top: { base: 'calc(8px + env(safe-area-inset-top))', lg: 'auto' },
      bottom: { base: 'auto', lg: '4' }
    }
});

interface MessageBarProps {
  message?: Message;
  isOtherWaiting: boolean;
  onClose: (id: number) => void;
}

const HOLD_CHECK_MS = 1000;

export function MessageBar({ message, isOtherWaiting, onClose }: MessageBarProps) {
  const barRef = useRef<HTMLDivElement>(null);
  const cameFrom = useRef<HTMLElement | null>(null);
  const closeRef = useRef(onClose);

  useEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    if (!message) return;
    let timer: ReturnType<typeof setTimeout>;
    const leave = () => {
      const bar = barRef.current;
      const isHeld =
        bar?.contains(document.activeElement) ||
        (window.matchMedia('(hover: hover)').matches && bar?.matches(':hover'));
      if (isHeld) timer = setTimeout(leave, HOLD_CHECK_MS);
      else closeRef.current(message.id);
    };
    timer = setTimeout(leave, getDuration(message, isOtherWaiting));
    return () => clearTimeout(timer);
  }, [message, isOtherWaiting]);

  useEffect(() => {
    const focusMessage = (e: KeyboardEvent) => {
      const button = barRef.current?.querySelector('button');
      if (!e.altKey || e.code !== 'KeyT' || !button) return;
      e.preventDefault();
      if (!barRef.current?.contains(document.activeElement)) {
        const { activeElement } = document;
        if (activeElement !== document.body) cameFrom.current = activeElement as HTMLElement;
      }
      button.focus();
    };
    const forgetOrigin = ({ target }: FocusEvent) => {
      if (!barRef.current?.contains(target as Node)) cameFrom.current = null;
    };
    window.addEventListener('keydown', focusMessage);
    document.addEventListener('focusin', forgetOrigin);
    return () => {
      window.removeEventListener('keydown', focusMessage);
      document.removeEventListener('focusin', forgetOrigin);
    };
  }, []);

  const close = () => {
    if (!message) return;
    // Back to the list for the keyboard. A finger or mouse never left it.
    cameFrom.current?.focus();
    cameFrom.current = null;
    onClose(message.id);
  };
  const { title, text, action } = message ? describeMessage(message) : {};

  return (
    <div role="status" aria-label="Messages" aria-live="polite">
      {message && (
        <div
          key={message.id}
          ref={barRef}
          data-scope="toast"
          data-type={message.type}
          className={bar}
        >
          <Box flex="1" minW="0">
            {title && (
              <Text fontSize="sm" fontWeight="semibold" truncate>
                {title}
              </Text>
            )}
            <Text
              color={title ? 'fg.muted' : 'fg.default'}
              fontSize="sm"
              lineClamp={title && action ? 1 : 3}
              overflowWrap="anywhere"
            >
              {text}
            </Text>
          </Box>
          {action && (
            <Button
              size="sm"
              variant="outline"
              flexShrink="0"
              h={{ base: '11', lg: '9' }}
              onClick={() => {
                action.onClick();
                close();
              }}
            >
              {action.label}
            </Button>
          )}
          <IconButton
            size="sm"
            variant="ghost"
            aria-label="Close message"
            flexShrink="0"
            minW={{ base: '11', lg: '9' }}
            h={{ base: '11', lg: '9' }}
            onClick={close}
          >
            <X />
          </IconButton>
        </div>
      )}
    </div>
  );
}
