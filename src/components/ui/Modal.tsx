import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { soundEngine } from '../../audio/soundEngine';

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
  useEffect(() => {
    if (!open || !onClose) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        soundEngine.playBack();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0b0c10]/90"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`w-full ${maxWidthClass} bg-[#0b0c10] border-[4px] border-[#f2efe9] shadow-[8px_8px_0_var(--mp-hero)] p-5 sm:p-6 mp-anim-rise`}
      >
        <div className="flex items-start justify-between gap-4 pb-3 mb-4 border-b-[3px] border-[#f2efe9]/25">
          <div>
            <h2 className="font-poster text-4xl font-black uppercase tracking-tight text-[#f2efe9] leading-none">
              {title}
            </h2>
            {subtitle && <p className="text-base text-[#c4c9d4] mt-1">{subtitle}</p>}
          </div>
          {onClose && (
            <button
              type="button"
              data-gamepad-back="true"
              onClick={() => {
                soundEngine.playBack();
                onClose();
              }}
              aria-label="Close modal"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center bg-[#ffe600] text-[#0b0c10] border-[3px] border-[#0b0c10] hover:bg-[#f2efe9] transition-colors cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" strokeWidth={2.8} />
            </button>
          )}
        </div>
        {children}
      </div>
    </div>
  );
};
