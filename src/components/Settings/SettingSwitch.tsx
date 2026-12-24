import { useId, type ReactNode } from 'react';
import { Switch } from '../ui/switch';
import { SettingRow } from './SettingRow';

interface SettingSwitchProps {
  title: string;
  description: ReactNode;
  checked: boolean;
  disabled?: boolean;
  onChange?: (checked: boolean) => void;
}

export function SettingSwitch({
  title,
  description,
  checked,
  disabled,
  onChange
}: SettingSwitchProps) {
  const titleId = useId();
  const inputId = useId();

  return (
    <SettingRow
      title={<label htmlFor={inputId}>{title}</label>}
      titleId={titleId}
      description={description}
    >
      <Switch
        ids={{ label: titleId, hiddenInput: inputId }}
        minH="11"
        pl="2"
        checked={checked}
        disabled={disabled}
        onCheckedChange={(e) => onChange?.(e.checked)}
      />
    </SettingRow>
  );
}
