import React from 'react';

export interface GlassCardProps extends React.HTMLAttributes<HTMLDivElement> {
  interactive?: boolean;
  accent?: boolean;
}

export const GlassCard: React.FC<GlassCardProps> = ({
  interactive = false,
  accent = false,
  className = '',
  style,
  children,
  ...rest
}) => {
  return (
    <div
      style={{
        borderColor: accent ? 'var(--sp-accent)' : undefined,
        ...style,
      }}
      className={`spatial-card rounded-[22px] ${
        interactive ? 'spatial-interactive cursor-pointer' : ''
      } ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
};
