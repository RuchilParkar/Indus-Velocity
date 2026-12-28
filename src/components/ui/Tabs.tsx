import { soundEngine } from '../../audio/soundEngine';

export interface TabOption<T extends string> {
  value: T;
  label: string;
  badge?: string | number;
}

interface TabsProps<T extends string> {
  options: TabOption<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}

export function Tabs<T extends string>({ options, value, onChange, className = '' }: TabsProps<T>) {
  return (
    <div
      className={`inline-flex flex-wrap items-center gap-1.5 p-1 bg-[#0b0c10] border-[3px] border-[#f2efe9] shadow-[4px_4px_0_#0b0c10] ${className}`}
      role="tablist"
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => {
              soundEngine.playClick();
              onChange(opt.value);
            }}
            onMouseEnter={() => soundEngine.playHover()}
            className={`relative flex items-center gap-2 min-h-[44px] px-4 py-1.5 font-body font-bold uppercase tracking-wider text-sm transition-colors duration-140 cursor-pointer ${
              active
                ? 'bg-[#ffe600] text-[#0b0c10]'
                : 'text-[#f2efe9] hover:bg-[#1d202b]'
            }`}
          >
            <span>{opt.label}</span>
            {opt.badge !== undefined && (
              <span
                className={`px-1.5 py-0.5 font-mono-tech text-xs font-bold ${
                  active ? 'bg-[#0b0c10] text-[#ffe600]' : 'bg-[#f2efe9]/15 text-[#f2efe9]'
                }`}
              >
                {opt.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
