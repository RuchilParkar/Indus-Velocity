import React, { useState } from 'react';
import { Check, CornerDownRight, Flag, MapPin, Timer } from 'lucide-react';
import { CIRCUIT_TRACKS } from '../../data/tracks';
import { CircuitTrack } from '../../types/game';
import { TrackPreviewSvg } from './TrackPreviewSvg';
import { soundEngine } from '../../audio/soundEngine';

interface TrackSelectionViewProps {
  selectedTrackId: string;
  isCompact?: boolean;
  isPortrait?: boolean;
  onSelectTrack: (trackId: string) => void;
}

export const TrackSelectionView: React.FC<TrackSelectionViewProps> = ({
  selectedTrackId,
  isCompact = false,
  isPortrait = false,
  onSelectTrack,
}) => {
  const [inspectedId, setInspectedId] = useState<string>(selectedTrackId);
  const inspectedTrack: CircuitTrack =
    CIRCUIT_TRACKS.find((t) => t.id === inspectedId) ?? CIRCUIT_TRACKS[0];
  const isSelected = inspectedTrack.id === selectedTrackId;

  if (isCompact) {
    return (
      <div
        data-testid="tracks-mobile-layout"
        className={`relative z-10 flex-1 min-h-0 overflow-hidden px-3 py-2 flex ${
          isPortrait ? 'flex-col gap-2' : 'flex-row gap-2.5'
        }`}
      >
        <div
          className={`flex flex-col min-h-0 shrink-0 ${
            isPortrait ? 'max-h-[30%]' : 'w-[42%] h-full'
          }`}
        >
          <div className="text-[11px] font-medium text-[#A1A7B3] mb-1 shrink-0">
            Circuits ({CIRCUIT_TRACKS.length})
          </div>
          <div className="flex-1 min-h-0 scroll-panel custom-scroll pr-1 space-y-1.5">
            {CIRCUIT_TRACKS.map((track, idx) => {
              const activeInGame = track.id === selectedTrackId;
              const viewing = track.id === inspectedId;
              return (
                <button
                  key={track.id}
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    setInspectedId(track.id);
                  }}
                  className={`w-full px-3 py-2 min-h-[56px] rounded-md border text-left flex items-center gap-2.5 cursor-pointer ${
                    viewing ? 'bg-[#181B22] border-[#E10600]' : 'bg-[#12141A]/90 border-white/[0.07]'
                  }`}
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1 text-[10px] font-mono-tech text-[#8E95A3]">
                      <span>0{idx + 1} · {track.city}</span>
                      {activeInGame && <span className="text-[#E10600] font-semibold">Selected</span>}
                    </div>
                    <div className="text-xs font-semibold text-[#F4F5F7] truncate">{track.name}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex-1 min-h-0 paddock-panel p-3 flex flex-col justify-between gap-2">
          <div className="flex items-start justify-between gap-2 shrink-0">
            <div className="min-w-0">
              <div className="text-[11px] text-[#A1A7B3] truncate">
                {inspectedTrack.city}, {inspectedTrack.country}
              </div>
              <h2 className="font-display text-[clamp(1rem,2.6vw,1.35rem)] font-semibold text-[#F4F5F7] truncate">
                {inspectedTrack.name}
              </h2>
            </div>
            <span className="px-2 py-0.5 rounded bg-[#181B22] border border-white/[0.07] text-[10px] text-[#A1A7B3] shrink-0">
              {inspectedTrack.difficultyLabel}
            </span>
          </div>

          <div className="flex-1 min-h-0 scroll-panel custom-scroll space-y-2 pr-0.5">
            <div className="rounded-md bg-[#0B0D11] border border-white/[0.06] p-2 h-28 sm:h-32 relative">
              <TrackPreviewSvg track={inspectedTrack} />
            </div>
            <p className="text-xs text-[#A1A7B3] leading-snug">{inspectedTrack.description}</p>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="paddock-card p-2">
                <div className="text-[10px] text-[#6E7685]">Length</div>
                <div className="font-mono-tech font-semibold text-[#F4F5F7]">{inspectedTrack.lengthKm} km</div>
              </div>
              <div className="paddock-card p-2">
                <div className="text-[10px] text-[#6E7685]">Turns</div>
                <div className="font-mono-tech font-semibold text-[#F4F5F7]">{inspectedTrack.corners}</div>
              </div>
              <div className="paddock-card p-2">
                <div className="text-[10px] text-[#6E7685]">Record</div>
                <div className="font-mono-tech font-semibold text-[#F4F5F7]">{inspectedTrack.lapRecord}</div>
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={isSelected}
            onClick={() => {
              soundEngine.playClick();
              onSelectTrack(inspectedTrack.id);
            }}
            className={`w-full min-h-[56px] px-4 rounded-lg text-sm font-semibold flex items-center justify-center gap-2 shrink-0 ${
              isSelected
                ? 'bg-[#17211A] text-emerald-400 border border-emerald-500/30 cursor-default'
                : 'bg-[#E10600] hover:bg-[#C90600] text-[#F4F5F7] cursor-pointer'
            }`}
          >
            {isSelected ? (
              <>
                <Check className="w-4 h-4" strokeWidth={1.6} />
                <span>Circuit selected</span>
              </>
            ) : (
              <span>Select circuit</span>
            )}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative z-10 flex-1 overflow-y-auto custom-scroll px-3.5 sm:px-6 md:px-8 py-4 sm:py-6">
      <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-start">
        {/* Left: Available Circuits */}
        <div className="lg:col-span-5 flex flex-col max-h-[34dvh] lg:max-h-[76vh]">
          <div className="text-xs font-medium text-[#A1A7B3] mb-2 shrink-0">
            Circuits ({CIRCUIT_TRACKS.length})
          </div>

          <div className="flex-1 overflow-y-auto custom-scroll pr-1 space-y-2">
            {CIRCUIT_TRACKS.map((track, idx) => {
              const activeInGame = track.id === selectedTrackId;
              const viewing = track.id === inspectedId;

              return (
                <button
                  key={track.id}
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    setInspectedId(track.id);
                  }}
                  onMouseEnter={() => soundEngine.playHover()}
                  className={`w-full p-3.5 rounded-md border text-left transition-colors flex items-center gap-4 cursor-pointer ${
                    viewing
                      ? 'bg-[#181B22] border-[#E10600]'
                      : 'bg-[#12141A]/90 border-white/[0.07] hover:border-white/[0.16]'
                  }`}
                >
                  <div className="w-24 h-16 shrink-0 rounded bg-[#0B0D11] border border-white/[0.06] p-1">
                    <TrackPreviewSvg track={track} showStartMarker={false} />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-tech text-[11px] text-[#8E95A3]">
                        0{idx + 1} · {track.city}
                      </span>
                      {activeInGame && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#E10600]">
                          <Check className="w-3.5 h-3.5" strokeWidth={1.5} />
                          Selected
                        </span>
                      )}
                    </div>
                    <div className="text-sm font-semibold text-[#F4F5F7] truncate mt-0.5">
                      {track.name}
                    </div>
                    <div className="font-mono-tech text-xs text-[#8E95A3] mt-1">
                      {track.lengthKm} km · {track.corners} turns
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Circuit Preview & Info */}
        <div className="lg:col-span-7 paddock-panel p-6">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-white/[0.07]">
            <div>
              <div className="flex items-center gap-1.5 text-xs text-[#A1A7B3]">
                <MapPin className="w-3.5 h-3.5 text-[#6E7685]" strokeWidth={1.5} />
                <span>
                  {inspectedTrack.city}, {inspectedTrack.country}
                </span>
              </div>
              <h2 className="font-display text-2xl font-semibold text-[#F4F5F7] mt-1">
                {inspectedTrack.name}
              </h2>
            </div>

            <span className="px-2.5 py-1 rounded bg-[#181B22] border border-white/[0.07] text-xs font-medium text-[#A1A7B3]">
              {inspectedTrack.difficultyLabel}
            </span>
          </div>

          <div className="mt-4 rounded-md bg-[#0B0D11] border border-white/[0.06] p-4 h-64 md:h-72 relative">
            <TrackPreviewSvg track={inspectedTrack} />
            <div className="absolute bottom-3 left-4 flex items-center gap-4 text-[11px] text-[#A1A7B3]">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#E10600] border border-white inline-block" />
                Start/finish
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#6E7685] inline-block" />
                Sector timing
              </span>
            </div>
          </div>

          <p className="mt-4 text-sm text-[#A1A7B3] leading-relaxed">{inspectedTrack.description}</p>

          <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-white/[0.07]">
            <div className="paddock-card p-3">
              <div className="flex items-center gap-1.5 text-[11px] text-[#6E7685]">
                <Flag className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span>Length</span>
              </div>
              <div className="font-mono-tech text-base font-semibold text-[#F4F5F7] mt-1">
                {inspectedTrack.lengthKm} km
              </div>
            </div>

            <div className="paddock-card p-3">
              <div className="flex items-center gap-1.5 text-[11px] text-[#6E7685]">
                <CornerDownRight className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span>Corners</span>
              </div>
              <div className="font-mono-tech text-base font-semibold text-[#F4F5F7] mt-1">
                {inspectedTrack.corners}
              </div>
            </div>

            <div className="paddock-card p-3">
              <div className="flex items-center gap-1.5 text-[11px] text-[#6E7685]">
                <Timer className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span>Lap record</span>
              </div>
              <div className="font-mono-tech text-base font-semibold text-[#F4F5F7] mt-1">
                {inspectedTrack.lapRecord}
              </div>
            </div>

            <div className="paddock-card p-3">
              <div className="text-[11px] text-[#6E7685]">Track width</div>
              <div className="font-mono-tech text-base font-semibold text-[#F4F5F7] mt-1">
                {inspectedTrack.trackWidth} m
              </div>
            </div>
          </div>

          <div className="mt-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-4 border-t border-white/[0.07]">
            <div className="text-xs text-[#6E7685]">
              Surface: <span className="text-[#A1A7B3]">{inspectedTrack.surfaceType}</span>
            </div>

            <button
              type="button"
              disabled={isSelected}
              onClick={() => {
                soundEngine.playClick();
                onSelectTrack(inspectedTrack.id);
              }}
              className={`h-10 px-6 rounded-md text-sm font-semibold flex items-center justify-center gap-2 transition-colors ${
                isSelected
                  ? 'bg-[#17211A] text-emerald-400 border border-emerald-500/30 cursor-default'
                  : 'bg-[#E10600] hover:bg-[#C90600] text-[#F4F5F7] cursor-pointer'
              }`}
            >
              {isSelected ? (
                <>
                  <Check className="w-4 h-4" strokeWidth={1.5} />
                  <span>Circuit selected</span>
                </>
              ) : (
                <span>Select circuit</span>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
