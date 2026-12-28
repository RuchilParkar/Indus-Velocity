import React from 'react';

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  selected?: boolean;
  accentColor?: string;
  interactive?: boolean;
}

export const Card: React.FC<CardProps> = ({
  selected = false,
  accentColor,
  interactive = true,
  className = '',
  style,
  children,
  ...rest
}) => {
  return (
    <div
      style={{
        ...(accentColor && selected ? { borderColor: accentColor } : {}),
        ...style,
      }}
      className={[
        'relative rc-clip-md rc-carbon-strong border transition-[transform,opacity,border-color] duration-200',
        selected ? 'border-[var(--rc-hero)]' : 'border-white/15',
        interactive ? 'hover:-translate-y-0.5 hover:border-white/35' : '',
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
