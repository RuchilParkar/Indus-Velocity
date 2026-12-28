import React from 'react';

interface PanelProps extends React.HTMLAttributes<HTMLDivElement> {
  strong?: boolean;
  accent?: 'none' | 'red' | 'cyan' | 'gold' | 'hero' | 'neon';
}

export const Panel: React.FC<PanelProps> = ({
  strong = false,
  accent: _accent = 'none',
  className = '',
  children,
  ...rest
}) => {
  return (
    <div
      className={[
        'relative border-[3px] border-[#f2efe9] shadow-[5px_5px_0_#0b0c10]',
        strong ? 'bg-[#0b0c10]' : 'bg-[#14161d]',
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
