import { useEffect } from 'react';
import { useSpace } from '../../contexts/SpaceContext';

const SCRIPT = `document.documentElement.dataset.space =
  localStorage.getItem('hamflow-space') === 'personal' ? 'personal' : 'work';`;

export function SpaceColorScript() {
  return <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />;
}

export function useSpaceColor() {
  const { currentSpace } = useSpace();

  useEffect(() => {
    document.documentElement.dataset.space = currentSpace;
  }, [currentSpace]);
}
