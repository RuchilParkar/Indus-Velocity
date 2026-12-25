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
      className={`inline-flex items-center p-1 rounded-xl bg-black/45 border border-white/10 backdrop-blur-md ${className}`}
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
            className={`relative flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-display font-bold tracking-wide transition-all cursor-pointer ${
              active
                ? 'bg-[linear-gradient(115deg,#ff1e1e_0%,#ff6b1a_100%)] text-white shadow-[0_6px_18px_rgba(255,48,24,0.35)]'
                : 'text-[#a3acbd] hover:text-white hover:bg-white/[0.06]'
            }`}
          >
            <span>{opt.label}</span>
            {opt.badge !== undefined && (
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-mono-tech ${
                  active ? 'bg-black/25 text-white' : 'bg-white/10 text-[#cbd5e1]'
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
