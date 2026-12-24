import { ExternalLink } from 'lucide-react';
import { styled } from 'styled-system/jsx';

export function HabitLink({ href, name }: { href: string; name: string }) {
  return (
    <styled.a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Open link of ${name}`}
      display="inline-flex"
      flexShrink="0"
      justifyContent="center"
      alignItems="center"
      minW={{ base: '11', lg: '6' }}
      minH={{ base: '11', lg: '8' }}
      color="fg.muted"
    >
      <ExternalLink width="14" height="14" aria-hidden />
    </styled.a>
  );
}
