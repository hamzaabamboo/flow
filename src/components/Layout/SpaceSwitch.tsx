import { css } from 'styled-system/css';
import { Grid } from 'styled-system/jsx';
import { useSpace, type Space } from '../../contexts/SpaceContext';

const SPACES: Array<{ value: Space; label: string }> = [
  { value: 'work', label: 'Work' },
  { value: 'personal', label: 'Personal' }
];

const option = css({
  borderColor: 'transparent',
  borderRadius: 'l2',
  borderWidth: '1px',
  minH: { base: '11', lg: '7' },
  color: 'fg.muted',
  fontSize: 'sm',
  fontWeight: 'medium',
  cursor: 'pointer',
  _hover: { color: 'fg.default' },
  '&[aria-pressed=true]': {
    borderColor: 'border.subtle',
    color: 'fg.default',
    bg: 'bg.default'
  }
});

export function SpaceSwitch() {
  const { currentSpace, setCurrentSpace } = useSpace();

  return (
    <Grid
      role="group"
      aria-label="Space"
      gap="0"
      columns={2}
      borderRadius="l3"
      w="full"
      p="0.5"
      bg="bg.muted"
    >
      {SPACES.map(({ value, label }) => (
        <button
          key={value}
          type="button"
          className={option}
          aria-pressed={value === currentSpace}
          onClick={() => setCurrentSpace(value)}
        >
          {label}
        </button>
      ))}
    </Grid>
  );
}
