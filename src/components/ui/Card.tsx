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
        ...(accentColor && selected ? { borderColor: accentColor, boxShadow: `0 0 0 1px ${accentColor}55, 0 14px 34px rgba(0,0,0,0.48)` } : {}),
        ...style,
      }}
      className={[
        'relative rounded-xl border bg-[linear-gradient(155deg,rgba(20,24,35,0.86)_0%,rgba(10,13,20,0.8)_100%)] backdrop-blur-md transition-all duration-200',
        selected
          ? 'border-[#ff4b1f]/80 shadow-[0_0_0_1px_rgba(255,75,31,0.35),0_14px_34px_rgba(0,0,0,0.48)]'
          : 'border-white/10 shadow-[0_10px_28px_rgba(0,0,0,0.36)]',
        interactive ? 'hover:-translate-y-0.5 hover:border-white/24' : '',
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
