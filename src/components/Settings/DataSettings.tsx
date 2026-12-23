import { useMutation } from '@tanstack/react-query';
import { format } from 'date-fns';
import { Download, Upload } from 'lucide-react';
import { api } from '../../api/client';
import { useToaster } from '../../contexts/ToasterContext';
import { Button } from '../ui/button';
import { PageSection } from './PageSection';
import { SettingRow } from './SettingRow';

const downloadJson = (data: unknown, fileName: string) => {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export function DataSettings() {
  const { toast } = useToaster();

  const exportData = useMutation({
    mutationFn: async () => {
      const { data, error } = await api.api.settings.export.get();
      if (error || !data) throw new Error('Could not export your data. Try again.');
      downloadJson(data, `hamflow-${format(new Date(), 'yyyy-MM-dd')}.json`);
    },
    onError: ({ message }) => toast?.(message, { title: 'Error', type: 'error' })
  });

  return (
    <PageSection title="Data Management">
      <SettingRow title="Export data" description="Download all your data as JSON">
        <Button
          variant="outline"
          size="sm"
          h={{ base: '11', lg: '9' }}
          loading={exportData.isPending}
          onClick={() => exportData.mutate()}
        >
          <Download width="16" height="16" />
          Export
        </Button>
      </SettingRow>
      <SettingRow title="Import data" description="Upload previously exported data (Coming soon)">
        <Button variant="outline" size="sm" h={{ base: '11', lg: '9' }} disabled>
          <Upload width="16" height="16" />
          Import
        </Button>
      </SettingRow>
    </PageSection>
  );
}
