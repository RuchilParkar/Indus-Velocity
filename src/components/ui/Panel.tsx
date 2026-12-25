import React from 'react';

interface PanelProps extends React.HTMLAttributes<HTMLDivElement> {
  strong?: boolean;
  accent?: 'none' | 'red' | 'cyan' | 'gold';
}

const ACCENT_CLASSES: Record<NonNullable<PanelProps['accent']>, string> = {
  none: '',
  red: 'border-l-2 border-l-[#ff3b1f]',
  cyan: 'border-l-2 border-l-[#22d3ee]',
  gold: 'border-l-2 border-l-[#f5b942]',
};

export const Panel: React.FC<PanelProps> = ({
  strong = false,
  accent = 'none',
  className = '',
  children,
  ...rest
}) => {
  return (
    <div
      className={[
        strong ? 'iv-glass-panel-strong' : 'iv-glass-panel',
        ACCENT_CLASSES[accent],
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...rest}
    >
      {children}
    </div>
  );
};
