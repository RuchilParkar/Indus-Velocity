import React from 'react';
import { X } from 'lucide-react';
import { Panel } from './Panel';

interface ModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose?: () => void;
  children: React.ReactNode;
  maxWidthClass?: string;
}

export const Modal: React.FC<ModalProps> = ({
  open,
  title,
  subtitle,
  onClose,
  children,
  maxWidthClass = 'max-w-lg',
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/72 backdrop-blur-md">
      <Panel strong accent="red" className={`w-full ${maxWidthClass} p-5 sm:p-6 iv-anim-rise`}>
        <div className="flex items-start justify-between gap-4 pb-3 mb-4 border-b border-white/10">
          <div>
            <h2 className="font-hero text-lg sm:text-xl font-bold tracking-wide text-white italic">
              {title}
            </h2>
            {subtitle && <p className="text-xs text-[#9ca5b8] mt-1">{subtitle}</p>}
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="w-8 h-8 rounded-lg flex items-center justify-center bg-white/[0.06] hover:bg-white/[0.14] text-[#cbd5e1] hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        {children}
      </Panel>
    </div>
  );
};
