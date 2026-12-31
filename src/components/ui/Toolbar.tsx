import React from 'react';

export interface ToolbarProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
}

/**
 * Pill-shaped floating toolbar sitting at the bottom or top edge of a spatial view.
 */
export const Toolbar: React.FC<ToolbarProps> = ({
  children,
  className = '',
  ...rest
}) => {
  return (
    <div
      className={`spatial-glass rounded-full px-3 py-2 inline-flex items-center gap-2 ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
};
