import React from 'react';
import { soundEngine } from '../../audio/soundEngine';

export interface TabRailItem {
  id: string;
  label: string;
  icon: React.ReactNode;
}

interface TabRailProps {
  items: TabRailItem[];
  activeId: string;
  onChange: (id: string) => void;
  className?: string;
}

/**
 * Floating vertical pill rail that sits just outside a GlassWindow.
 */
export const TabRail: React.FC<TabRailProps> = ({
  items,
  activeId,
  onChange,
  className = '',
}) => {
  return (
    <nav
      aria-label="Section rail"
      className={`spatial-glass rounded-full p-2 flex flex-col gap-2 ${className}`}
    >
      {items.map((item) => {
        const active = item.id === activeId;
        return (
          <button
            key={item.id}
            type="button"
            title={item.label}
            aria-label={item.label}
            aria-pressed={active}
            onMouseEnter={() => soundEngine.playHover()}
            onClick={() => {
              soundEngine.playClick();
              onChange(item.id);
            }}
            className={`spatial-interactive w-11 h-11 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
              active
                ? 'bg-[var(--sp-accent)] text-[var(--sp-accent-ink)] shadow-[0_6px_18px_var(--sp-accent-glow)]'
                : 'text-[var(--sp-ink-muted)] hover:bg-white/12 hover:text-[var(--sp-ink)]'
            }`}
          >
            {item.icon}
          </button>
        );
      })}
    </nav>
  );
};
