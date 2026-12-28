import { ReactNode, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '../utils';

export type RowContextMenuAction = {
  key: string;
  label: string;
  icon?: ReactNode;
  disabled?: boolean;
  title?: string;
  variant?: 'default' | 'destructive';
  onSelect: () => void;
};

type RowContextMenuProps = {
  x: number;
  y: number;
  actions: RowContextMenuAction[];
  onClose: () => void;
};

const RowContextMenu = ({ x, y, actions, onClose }: RowContextMenuProps) => {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleMouseDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        onClose();
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };

    document.addEventListener('mousedown', handleMouseDown, true);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', onClose);
    window.addEventListener('blur', onClose);
    window.addEventListener('scroll', onClose, true);

    return () => {
      document.removeEventListener('mousedown', handleMouseDown, true);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', onClose);
      window.removeEventListener('blur', onClose);
      window.removeEventListener('scroll', onClose, true);
    };
  }, [onClose]);

  useEffect(() => {
    const first = menuRef.current?.querySelector<HTMLButtonElement>(
      'button:not([disabled])',
    );
    first?.focus();
  }, []);

  const moveFocus = (delta: number) => {
    const buttons = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>(
        'button:not([disabled])',
      ) ?? [],
    );
    if (buttons.length === 0) {
      return;
    }

    const current = buttons.indexOf(
      document.activeElement as HTMLButtonElement,
    );
    const next = (current + delta + buttons.length) % buttons.length;
    buttons[next].focus();
  };

  const hasSeparator = actions.some(
    (action, index) => action.variant === 'destructive' && index > 0,
  );
  const menuWidth = 200;
  const menuHeight = actions.length * 30 + (hasSeparator ? 15 : 12);
  const left = Math.max(8, Math.min(x, window.innerWidth - menuWidth));
  const top = Math.max(8, Math.min(y, window.innerHeight - menuHeight));

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label="Row actions"
      style={{ left, top }}
      onKeyDown={(event) => {
        if (event.key === 'ArrowDown') {
          event.preventDefault();
          moveFocus(1);
        } else if (event.key === 'ArrowUp') {
          event.preventDefault();
          moveFocus(-1);
        }
      }}
      className="fixed z-[60] w-48 rounded-md border border-popover-border bg-card p-1 font-sans text-xs text-popover-foreground shadow-md outline-none"
    >
      {actions.map((action, index) => (
        <div key={action.key}>
          {action.variant === 'destructive' && index > 0 && (
            <div className="my-1 border-t border-border" />
          )}
          <button
            type="button"
            role="menuitem"
            disabled={action.disabled}
            title={action.title}
            onClick={(event) => {
              event.stopPropagation();
              onClose();
              action.onSelect();
            }}
            className={cn(
              'flex w-full items-center gap-2 rounded px-2 py-1.5 text-left font-sans text-xs outline-none transition-colors focus-visible:bg-white/10 disabled:pointer-events-none disabled:opacity-40',
              action.variant === 'destructive'
                ? 'text-red-400 hover:bg-red-500/15 focus-visible:bg-red-500/15'
                : 'text-popover-foreground hover:bg-white/10 focus-visible:bg-white/10',
            )}
          >
            <span className="flex h-4 w-4 shrink-0 items-center justify-center">
              {action.icon}
            </span>
            <span className="flex-1 truncate">{action.label}</span>
          </button>
        </div>
      ))}
    </div>,
    document.body,
  );
};

export default RowContextMenu;
