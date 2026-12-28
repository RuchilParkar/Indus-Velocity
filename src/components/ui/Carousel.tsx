import React, { useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { soundEngine } from '../../audio/soundEngine';

interface CarouselProps {
  children: React.ReactNode;
  label?: string;
  onPrev?: () => void;
  onNext?: () => void;
  className?: string;
}

export const Carousel: React.FC<CarouselProps> = ({
  children,
  label = 'Horizontal carousel',
  onPrev,
  onNext,
  className = '',
}) => {
  const trackRef = useRef<HTMLDivElement>(null);

  const nudgeScroll = (dir: -1 | 1) => {
    soundEngine.playClick();
    if (dir < 0 && onPrev) {
      onPrev();
    } else if (dir > 0 && onNext) {
      onNext();
    } else if (trackRef.current) {
      trackRef.current.scrollBy({ left: dir * 280, behavior: 'smooth' });
    }
  };

  return (
    <div className={`relative flex items-center gap-2 ${className}`} role="region" aria-label={label}>
      <button
        type="button"
        onClick={() => nudgeScroll(-1)}
        onMouseEnter={() => soundEngine.playHover()}
        aria-label="Previous item"
        className="min-w-[44px] min-h-[44px] bg-[#ffe600] text-[#0b0c10] border-[3px] border-[#0b0c10] shadow-[3px_3px_0_#0b0c10] hover:bg-[#f2efe9] flex items-center justify-center transition-colors cursor-pointer shrink-0 active:translate-x-[1px] active:translate-y-[1px]"
      >
        <ChevronLeft className="w-5 h-5" strokeWidth={2.8} />
      </button>

      <div
        ref={trackRef}
        className="flex-1 min-w-0 flex items-stretch gap-3 overflow-x-auto custom-scroll scroll-smooth py-1"
      >
        {children}
      </div>

      <button
        type="button"
        onClick={() => nudgeScroll(1)}
        onMouseEnter={() => soundEngine.playHover()}
        aria-label="Next item"
        className="min-w-[44px] min-h-[44px] bg-[#ffe600] text-[#0b0c10] border-[3px] border-[#0b0c10] shadow-[3px_3px_0_#0b0c10] hover:bg-[#f2efe9] flex items-center justify-center transition-colors cursor-pointer shrink-0 active:translate-x-[1px] active:translate-y-[1px]"
      >
        <ChevronRight className="w-5 h-5" strokeWidth={2.8} />
      </button>
    </div>
  );
};
