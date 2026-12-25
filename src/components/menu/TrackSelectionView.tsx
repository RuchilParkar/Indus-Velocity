import React, { useState } from 'react';
import { Check, CornerDownRight, Flag, MapPin, Ruler, Timer } from 'lucide-react';
import { CIRCUIT_TRACKS } from '../../data/tracks';
import { CircuitTrack } from '../../types/game';
import { TrackPreviewSvg } from './TrackPreviewSvg';
import { Button, Chip, Panel } from '../ui';
import { soundEngine } from '../../audio/soundEngine';

interface TrackSelectionViewProps {
  selectedTrackId: string;
  isCompact?: boolean;
  isPortrait?: boolean;
  onSelectTrack: (trackId: string) => void;
}

const BIOME_BACKDROPS: Record<string, { gradient: string; accent: string; tag: string }> = {
  'himalayan-ridge': {
    gradient: 'linear-gradient(135deg, rgba(22,74,48,0.55) 0%, rgba(16,24,38,0.88) 55%, rgba(194,108,32,0.45) 100%)',
    accent: '#f5b942',
    tag: 'Parkland High-Speed',
  },
  'indus-gp': {
    gradient: 'linear-gradient(135deg, rgba(168,85,24,0.48) 0%, rgba(14,20,34,0.88) 60%, rgba(20,83,45,0.42) 100%)',
    accent: '#fb923c',
    tag: 'Grand Prix Sweeper',
  },
  'gwadar-cliffs': {
    gradient: 'linear-gradient(135deg, rgba(14,116,144,0.52) 0%, rgba(12,18,32,0.88) 60%, rgba(234,179,8,0.34) 100%)',
    accent: '#22d3ee',
    tag: 'Coastal Street Circuit',
  },
  'islamabad-margalla': {
    gradient: 'linear-gradient(135deg, rgba(124,45,180,0.45) 0%, rgba(8,10,22,0.92) 55%, rgba(14,165,233,0.4) 100%)',
    accent: '#a78bfa',
    tag: 'Night Neon Technical',
  },
  'lahore-marina': {
    gradient: 'linear-gradient(135deg, rgba(220,38,38,0.42) 0%, rgba(12,14,26,0.9) 55%, rgba(245,158,11,0.42) 100%)',
    accent: '#f87171',
    tag: 'Twilight Marina Finale',
  },
  'thar-speedring': {
    gradient: 'linear-gradient(135deg, rgba(55,65,81,0.58) 0%, rgba(12,16,24,0.92) 55%, rgba(22,101,52,0.44) 100%)',
    accent: '#4ade80',
    tag: 'Classic Fast Airfield',
  },
};

const getBiome = (id: string) =>
  BIOME_BACKDROPS[id] ?? {
    gradient: 'linear-gradient(135deg, rgba(30,41,59,0.55), rgba(10,12,20,0.92))',
    accent: '#22d3ee',
    tag: 'FIA Grade 1 Circuit',
  };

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
  const biome = getBiome(inspectedTrack.id);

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
          <div className="text-[10px] font-display font-bold uppercase tracking-[0.18em] text-[#9aa6bc] mb-1 shrink-0">
            Circuits ({CIRCUIT_TRACKS.length})
          </div>
          <div className="flex-1 min-h-0 scroll-panel custom-scroll pr-1 space-y-1.5">
            {CIRCUIT_TRACKS.map((track, idx) => {
              const activeInGame = track.id === selectedTrackId;
              const viewing = track.id === inspectedId;
              const tb = getBiome(track.id);
              return (
                <button
                  key={track.id}
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    setInspectedId(track.id);
                  }}
                  style={{ backgroundImage: viewing ? tb.gradient : undefined }}
                  className={`w-full px-3 py-2 min-h-[56px] rounded-xl border text-left flex items-center gap-2.5 cursor-pointer backdrop-blur-md transition-all ${
                    viewing
                      ? 'border-[#ff451f] shadow-[0_0_16px_rgba(255,58,24,0.2)]'
                      : 'bg-[#10141e]/82 border-white/10'
                  }`}
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1 text-[10px] font-mono-tech text-[#aab5c9]">
                      <span>0{idx + 1} · {track.city}</span>
                      {activeInGame && <span className="text-[#4ade80] font-bold">Active</span>}
                    </div>
                    <div className="font-display text-xs font-bold text-white truncate">{track.name}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <Panel strong accent="cyan" className="flex-1 min-h-0 p-3 flex flex-col justify-between gap-2">
          <div className="flex items-start justify-between gap-2 shrink-0">
            <div className="min-w-0">
              <div className="text-[11px] text-[#9fb0c8] truncate">
                {inspectedTrack.city}, {inspectedTrack.country}
              </div>
              <h2 className="font-hero italic font-bold text-[clamp(0.95rem,2.6vw,1.3rem)] text-white truncate">
                {inspectedTrack.name}
              </h2>
            </div>
            <Chip tone="accent" className="py-0.5 text-[10px] shrink-0">
              {inspectedTrack.difficultyLabel}
            </Chip>
          </div>

          <div className="flex-1 min-h-0 scroll-panel custom-scroll space-y-2 pr-0.5">
            <div
              className="rounded-xl border border-white/10 p-2 h-28 sm:h-32 relative overflow-hidden"
              style={{ backgroundImage: biome.gradient }}
            >
              <TrackPreviewSvg track={inspectedTrack} />
            </div>
            <p className="text-xs text-[#b5bfd2] leading-snug">{inspectedTrack.description}</p>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="p-2 rounded-lg bg-white/[0.04] border border-white/8">
                <div className="text-[9px] uppercase text-[#8290a8]">Length</div>
                <div className="font-mono-tech font-bold text-[#7eeeff]">{inspectedTrack.lengthKm} km</div>
              </div>
              <div className="p-2 rounded-lg bg-white/[0.04] border border-white/8">
                <div className="text-[9px] uppercase text-[#8290a8]">Turns</div>
                <div className="font-mono-tech font-bold text-[#f5b942]">{inspectedTrack.corners}</div>
              </div>
              <div className="p-2 rounded-lg bg-white/[0.04] border border-white/8">
                <div className="text-[9px] uppercase text-[#8290a8]">Record</div>
                <div className="font-mono-tech font-bold text-white">{inspectedTrack.lapRecord}</div>
              </div>
            </div>
          </div>

          <Button
            variant={isSelected ? 'secondary' : 'cta'}
            fullWidth
            disabled={isSelected}
            leftIcon={isSelected ? <Check className="w-4 h-4 text-emerald-400" /> : undefined}
            onClick={() => onSelectTrack(inspectedTrack.id)}
            className={`min-h-[56px] shrink-0 ${
              isSelected ? 'border-emerald-500/40 text-emerald-300 opacity-100' : ''
            }`}
          >
            {isSelected ? 'Circuit Selected' : 'Select Circuit'}
          </Button>
        </Panel>
      </div>
    );
  }

  return (
    <div className="relative z-10 flex-1 overflow-y-auto custom-scroll px-5 sm:px-7 md:px-10 py-5">
      <div className="max-w-[1440px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Scenic Circuit List */}
        <div className="lg:col-span-5 flex flex-col max-h-[34dvh] lg:max-h-[79vh]">
          <div className="flex items-center justify-between mb-2.5 shrink-0">
            <span className="text-[11px] font-display font-bold uppercase tracking-[0.18em] text-[#9aa6bc]">
              Global Circuits ({CIRCUIT_TRACKS.length})
            </span>
          </div>

          <div className="flex-1 overflow-y-auto custom-scroll pr-1 space-y-2.5">
            {CIRCUIT_TRACKS.map((track, idx) => {
              const activeInGame = track.id === selectedTrackId;
              const viewing = track.id === inspectedId;
              const tb = getBiome(track.id);

              return (
                <button
                  key={track.id}
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    setInspectedId(track.id);
                  }}
                  onMouseEnter={() => soundEngine.playHover()}
                  style={{ backgroundImage: viewing ? tb.gradient : undefined }}
                  className={`w-full p-3.5 rounded-xl border text-left transition-all duration-200 flex items-center gap-4 cursor-pointer backdrop-blur-md ${
                    viewing
                      ? 'border-[#ff451f] shadow-[0_0_24px_rgba(255,58,24,0.2)] translate-x-1'
                      : 'bg-[linear-gradient(145deg,rgba(16,20,30,0.82),rgba(10,12,18,0.78))] border-white/10 hover:border-white/25'
                  }`}
                >
                  <div className="w-24 h-16 shrink-0 rounded-lg bg-black/50 border border-white/10 p-1 overflow-hidden">
                    <TrackPreviewSvg track={track} showStartMarker={false} showSectors={viewing} />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-tech text-[10px] text-[#9aa6bc] uppercase tracking-wider">
                        0{idx + 1} · {track.city}
                      </span>
                      {activeInGame && (
                        <Chip tone="emerald" icon={<Check className="w-3 h-3" />} className="py-0.5 text-[9px]">
                          Active
                        </Chip>
                      )}
                    </div>
                    <div className="font-display text-sm sm:text-base font-bold text-white truncate mt-0.5">
                      {track.name}
                    </div>
                    <div className="font-mono-tech text-[11px] text-[#8d99b0] mt-1">
                      {track.lengthKm} km · {track.corners} turns · {tb.tag}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Hero Scenic Circuit Preview */}
        <Panel strong accent="red" className="lg:col-span-7 p-6 iv-anim-right">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-white/10">
            <div>
              <div className="flex items-center gap-1.5 text-xs text-[#9fb0c8]">
                <MapPin className="w-3.5 h-3.5 text-[#ff5a1f]" />
                <span>
                  {inspectedTrack.city}, {inspectedTrack.country}
                </span>
              </div>
              <h2 className="font-hero italic font-black text-2xl sm:text-3xl text-white mt-1 tracking-wide">
                {inspectedTrack.name}
              </h2>
            </div>

            <div className="flex items-center gap-2">
              <Chip tone="cyan">{biome.tag}</Chip>
              <Chip tone="accent">{inspectedTrack.difficultyLabel}</Chip>
            </div>
          </div>

          <div
            className="mt-4 rounded-xl border border-white/12 p-5 h-64 md:h-76 relative overflow-hidden shadow-[inset_0_0_60px_rgba(0,0,0,0.45)]"
            style={{ backgroundImage: biome.gradient }}
          >
            <TrackPreviewSvg track={inspectedTrack} />
            <div className="absolute bottom-3 left-4 flex flex-wrap items-center gap-3 text-[11px] font-display font-semibold text-white/85 bg-black/40 backdrop-blur-md px-3 py-1.5 rounded-full border border-white/10">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#22d3ee]" /> Sector 1
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#f5b942]" /> Sector 2
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#ff3b1f]" /> Sector 3
              </span>
            </div>
          </div>

          <p className="mt-4 text-sm text-[#bcc6d8] leading-relaxed">{inspectedTrack.description}</p>

          <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-white/10">
            <div className="p-3 rounded-xl bg-white/[0.04] border border-white/8">
              <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-[#8490a8]">
                <Flag className="w-3.5 h-3.5 text-[#22d3ee]" />
                <span>Length</span>
              </div>
              <div className="font-mono-tech text-base font-bold text-white mt-1">
                {inspectedTrack.lengthKm} km
              </div>
            </div>

            <div className="p-3 rounded-xl bg-white/[0.04] border border-white/8">
              <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-[#8490a8]">
                <CornerDownRight className="w-3.5 h-3.5 text-[#f5b942]" />
                <span>Corners</span>
              </div>
              <div className="font-mono-tech text-base font-bold text-white mt-1">
                {inspectedTrack.corners}
              </div>
            </div>

            <div className="p-3 rounded-xl bg-white/[0.04] border border-white/8">
              <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-[#8490a8]">
                <Timer className="w-3.5 h-3.5 text-[#ff5a1f]" />
                <span>Lap Record</span>
              </div>
              <div className="font-mono-tech text-base font-bold text-white mt-1">
                {inspectedTrack.lapRecord}
              </div>
            </div>

            <div className="p-3 rounded-xl bg-white/[0.04] border border-white/8">
              <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-[#8490a8]">
                <Ruler className="w-3.5 h-3.5 text-emerald-400" />
                <span>Track Width</span>
              </div>
              <div className="font-mono-tech text-base font-bold text-white mt-1">
                {inspectedTrack.trackWidth} m
              </div>
            </div>
          </div>

          <div className="mt-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-4 border-t border-white/10">
            <div className="text-xs text-[#8995ab]">
              Surface: <span className="text-white font-medium">{inspectedTrack.surfaceType}</span>
            </div>

            <Button
              variant={isSelected ? 'secondary' : 'cta'}
              size="lg"
              disabled={isSelected}
              leftIcon={isSelected ? <Check className="w-4 h-4 text-emerald-400" /> : undefined}
              onClick={() => onSelectTrack(inspectedTrack.id)}
              className={isSelected ? 'border-emerald-500/40 text-emerald-300 opacity-100' : ''}
            >
              {isSelected ? 'Circuit Selected' : 'Select Circuit'}
            </Button>
          </div>
        </Panel>
      </div>
    </div>
  );
};
