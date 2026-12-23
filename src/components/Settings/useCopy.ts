import { useToaster } from '../../contexts/ToasterContext';

export function useCopy() {
  const { toast } = useToaster();

  return async (text: string, name: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast?.(`${name} copied to clipboard`, { title: 'Copied!', type: 'success', duration: 3000 });
    } catch {
      toast?.('Failed to copy to clipboard', { title: 'Error', type: 'error' });
    }
  };
}
