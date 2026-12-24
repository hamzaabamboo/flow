import type { ReactNode } from 'react';
import { MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { AuthProvider, useAuth } from '../contexts/AuthContext';
import { SpaceProvider } from '../contexts/SpaceContext';
import { ColorModeProvider } from '../contexts/ColorModeContext';
import { ToasterProvider } from '../contexts/ToasterProvider';
import { DialogProvider } from '../utils/useDialogs';
import { AppShell } from '../components/Layout/AppShell';
import { SpaceColorScript } from '../components/Layout/SpaceColor';
import ErrorBoundary from '../components/utils/ErrorBoundary';
import { Text } from '../components/ui/text';
import { Box, Center } from 'styled-system/jsx';
// oxlint-disable-next-line import/no-unassigned-import
import '../index.css';

const queryClient: QueryClient = new QueryClient({
  mutationCache: new MutationCache({
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['stats'] });
    }
  }),
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5,
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
      networkMode: 'always'
    },
    mutations: { networkMode: 'always' }
  }
});

function AppContent({ children }: { children: ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return (
      <Center minHeight="100dvh" bg="bg.canvas">
        <Box textAlign="center">
          <Box
            borderColor="colorPalette.default"
            borderTopColor="transparent"
            borderRadius="full"
            borderWidth="4px"
            w="16"
            h="16"
            mx="auto"
            mb="4"
            borderStyle="solid"
            animation="spin 1s linear infinite"
          />
          <Text color="fg.muted" fontSize="lg">
            Loading your workspace...
          </Text>
        </Box>
      </Center>
    );
  }

  if (!isAuthenticated) {
    return (
      <Box colorPalette="blue" minHeight="100dvh" bg="bg.canvas">
        {children}
      </Box>
    );
  }

  return <AppShell>{children}</AppShell>;
}

export default function Layout({ children }: { children: ReactNode }) {
  useRegisterSW({ immediate: true });

  return (
    <QueryClientProvider client={queryClient}>
      <SpaceColorScript />
      <ColorModeProvider>
        <AuthProvider>
          <SpaceProvider>
            <ToasterProvider>
              <DialogProvider>
                <Box id="app">
                  <style>{`
                  @keyframes spin {
                    from { transform: rotate(0deg); }
                    to { transform: rotate(360deg); }
                  }
                  @keyframes slideDown {
                    from {
                      opacity: 0;
                      transform: translateY(-20px);
                    }
                    to {
                      opacity: 1;
                      transform: translateY(0);
                    }
                  }
                  @keyframes slideIn {
                    from {
                      transform: translateX(-100%);
                    }
                    to {
                      transform: translateX(0);
                    }
                  }
                `}</style>
                  <ErrorBoundary>
                    <AppContent>{children}</AppContent>
                  </ErrorBoundary>
                </Box>
              </DialogProvider>
            </ToasterProvider>
          </SpaceProvider>
        </AuthProvider>
      </ColorModeProvider>
    </QueryClientProvider>
  );
}
