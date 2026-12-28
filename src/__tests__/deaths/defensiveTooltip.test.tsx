/** @jest-environment jsdom */
import '@testing-library/jest-dom';
import { cleanup, render, screen } from '@testing-library/react';
import DefensiveIcon from 'renderer/DefensiveIcon';
import DefensiveTooltipContent from 'renderer/DefensiveTooltipContent';
import type { DefensiveItem } from 'renderer/defensiveDisplay';

const item = (overrides: Partial<DefensiveItem> = {}): DefensiveItem => ({
  abilityId: 871,
  abilityName: 'Shield Wall',
  state: 'ready',
  ...overrides,
});

afterEach(cleanup);

describe('DefensiveTooltipContent', () => {
  it('shows the state and cooldown for ready and cooling-down abilities', () => {
    const { rerender } = render(
      <DefensiveTooltipContent
        item={item({ state: 'ready', cooldownSec: 120 })}
      />,
    );
    expect(screen.getByText('Shield Wall')).toBeInTheDocument();
    expect(
      screen.getByText('Ready at death · 2m cooldown'),
    ).toBeInTheDocument();

    rerender(
      <DefensiveTooltipContent
        item={item({
          abilityName: 'Blur',
          state: 'cooldown',
          remainingSec: 231,
          certainty: 'estimated',
        })}
      />,
    );
    expect(screen.getByText('On cooldown · 3m 51s · est.')).toBeInTheDocument();
  });

  it('attributes active external defensives but not self-applied ones', () => {
    const { rerender } = render(
      <DefensiveTooltipContent
        item={item({
          state: 'active',
          sourceName: 'Priest',
          selfApplied: false,
        })}
      />,
    );
    expect(screen.getByText('From Priest')).toBeInTheDocument();

    rerender(
      <DefensiveTooltipContent
        item={item({
          state: 'active',
          sourceName: 'Self',
          selfApplied: true,
        })}
      />,
    );
    expect(screen.queryByText('From Self')).not.toBeInTheDocument();
  });
});

describe('DefensiveIcon fallback states', () => {
  it('uses ? for death fallbacks and the initial for cue fallbacks', () => {
    const { rerender } = render(<DefensiveIcon item={item()} />);
    expect(screen.getByText('?')).toBeInTheDocument();

    rerender(
      <DefensiveIcon
        item={item({ abilityName: 'Blur', state: 'cooldown' })}
        variant="cue"
      />,
    );
    expect(screen.getByText('B')).toBeInTheDocument();
    expect(screen.queryByText('?')).not.toBeInTheDocument();
  });
});
