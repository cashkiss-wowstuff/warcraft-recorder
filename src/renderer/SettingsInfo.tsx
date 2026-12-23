import { Info } from 'lucide-react';
import { Tooltip } from './components/Tooltip/Tooltip';

interface SettingsInfoProps {
  content: string;
  side?: 'bottom' | 'left' | 'top' | 'right';
  label?: string;
}

/**
 * Tooltip trigger with a real button hit area (28px) and a 16px glyph.
 * Kept separate from the shared Tooltip so other pages keep their existing
 * trigger styling.
 */
const SettingsInfo = ({ content, side = 'top', label }: SettingsInfoProps) => (
  <Tooltip content={content} side={side}>
    <button
      type="button"
      className="settings-info"
      aria-label={label ?? `More information: ${content}`}
    >
      <Info size={16} aria-hidden="true" />
    </button>
  </Tooltip>
);

export default SettingsInfo;
