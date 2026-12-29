import React, { useState } from 'react';
import { ArrowRight, UserCheck } from 'lucide-react';
import { soundEngine } from '../../audio/soundEngine';

interface DriverNameModalProps {
  initialName: string;
  onSaveName: (name: string) => void;
}

const PRESET_CALLSIGNS = ['Aarav', 'Kenji', 'Luca', 'Elena'];

export const DriverNameModal: React.FC<DriverNameModalProps> = ({ initialName, onSaveName }) => {
  const [nameInput, setNameInput] = useState(initialName === 'Racer' ? '' : initialName);
  const trimmed = nameInput.trim();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!trimmed) return;
    soundEngine.unlock();
    soundEngine.playClick();
    onSaveName(trimmed);
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#090A0C]/90 flex items-center justify-center p-3 safe-area-shell overflow-hidden">
      <form
        onSubmit={handleSubmit}
        className="paddock-panel w-full max-w-md max-h-full scroll-panel p-5 sm:p-6 border-t-2 border-t-[#E10600] space-y-4 sm:space-y-5"
      >
        <div>
          <div className="flex items-center gap-2 text-xs font-medium text-[#A1A7B3]">
            <UserCheck className="w-4 h-4 text-[#E10600]" strokeWidth={1.5} />
            <span>Indus Velocity · Super License Registration</span>
          </div>
          <h2 className="font-display text-2xl font-semibold text-[#F4F5F7] mt-1">
            Enter your driver name
          </h2>
          <p className="text-xs text-[#8E95A3] mt-1.5 leading-relaxed">
            Precision. Speed. Dominance. Saved locally on this device for your career story, grid entry, and race scoreboards.
          </p>
        </div>

        <div>
          <label htmlFor="driver-name-input" className="block text-xs font-medium text-[#A1A7B3] mb-2">
            Driver name
          </label>
          <input
            id="driver-name-input"
            type="text"
            autoFocus
            maxLength={18}
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            placeholder="e.g. Aarav, Kenji, Luca"
            className="w-full h-11 px-3.5 rounded-md bg-[#14171E] border border-white/[0.12] focus:border-[#E10600] text-sm font-medium text-[#F4F5F7] placeholder:text-[#6E7685] outline-none"
          />

          <div className="mt-2.5 flex items-center flex-wrap gap-1.5">
            <span className="text-[11px] text-[#6E7685] mr-1">Quick pick:</span>
            {PRESET_CALLSIGNS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setNameInput(preset);
                }}
                className="px-2.5 py-1 rounded bg-[#14171E] hover:bg-[#1C2029] border border-white/[0.08] text-[11px] font-medium text-[#A1A7B3] hover:text-[#F4F5F7] transition-colors cursor-pointer"
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        <button
          type="submit"
          disabled={!trimmed}
          className={`w-full h-10 rounded-md text-sm font-semibold flex items-center justify-center gap-2 transition-colors ${
            trimmed
              ? 'bg-[#E10600] hover:bg-[#C90600] text-[#F4F5F7] cursor-pointer'
              : 'bg-[#181B22] border border-white/[0.07] text-[#6E7685] cursor-not-allowed'
          }`}
        >
          <span>Enter paddock</span>
          <ArrowRight className="w-4 h-4" strokeWidth={1.5} />
        </button>
      </form>
    </div>
  );
};
