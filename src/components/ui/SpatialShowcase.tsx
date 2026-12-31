import React, { useState } from 'react';
import { Compass, Flag, Gauge as GaugeIcon, Settings, Sliders, Sparkles, Wrench } from 'lucide-react';
import {
  Button,
  Carousel,
  Gauge,
  GlassCard,
  GlassWindow,
  Modal,
  Pill,
  Slider,
  TabRail,
  Tabs,
  Toast,
  Toggle,
  Toolbar,
  Tooltip,
  useSpatialParallax,
} from './index';

export const SpatialShowcase: React.FC<{ onClose?: () => void }> = ({ onClose }) => {
  const parallax = useSpatialParallax(true);
  const [railTab, setRailTab] = useState('race');
  const [tab, setTab] = useState('glass');
  const [sliderVal, setSliderVal] = useState(64);
  const [toggleVal, setToggleVal] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [toastOpen, setToastOpen] = useState(true);

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto p-6 md:p-10 bg-[radial-gradient(circle_at_20%_20%,rgba(56,189,248,0.22),transparent_45%),radial-gradient(circle_at_80%_75%,rgba(129,140,248,0.18),transparent_45%),var(--sp-bg)]">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <Pill tone="accent">Dev Design System</Pill>
            <h1 className="text-3xl font-semibold mt-2 text-[var(--sp-ink)]">
              Indus Velocity Spatial UI Kit
            </h1>
          </div>
          {onClose && (
            <Button variant="secondary" onClick={onClose}>
              Back to game
            </Button>
          )}
        </div>

        <div className="flex items-start gap-4">
          <TabRail
            activeId={railTab}
            onChange={setRailTab}
            items={[
              { id: 'race', label: 'Race', icon: <Flag className="w-5 h-5" /> },
              { id: 'garage', label: 'Garage', icon: <Wrench className="w-5 h-5" /> },
              { id: 'tracks', label: 'Circuits', icon: <Compass className="w-5 h-5" /> },
              { id: 'settings', label: 'Settings', icon: <Settings className="w-5 h-5" /> },
            ]}
          />

          <GlassWindow parallax={parallax} className="flex-1 p-6 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <Tabs
                value={tab}
                onChange={setTab}
                options={[
                  { value: 'glass', label: 'Glass & Cards' },
                  { value: 'controls', label: 'Controls' },
                  { value: 'gauges', label: 'Gauges & Carousel' },
                ]}
              />
              <div className="flex items-center gap-2">
                <Pill>Neutral</Pill>
                <Pill tone="accent">Accent</Pill>
                <Pill tone="emerald">Optimal</Pill>
                <Pill tone="amber">Warning</Pill>
                <Pill tone="rose">Alert</Pill>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <GlassCard interactive className="p-4 space-y-2">
                <div className="text-sm font-semibold text-[var(--sp-ink)]">Interactive GlassCard</div>
                <p className="text-xs text-[var(--sp-ink-muted)]">
                  Hover or focus to lift forward with specular border glow.
                </p>
              </GlassCard>
              <GlassCard accent className="p-4 space-y-2">
                <div className="text-sm font-semibold text-[var(--sp-ink)]">Accent GlassCard</div>
                <p className="text-xs text-[var(--sp-ink-muted)]">
                  Highlights selected state without harsh borders.
                </p>
              </GlassCard>
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="primary">Primary</Button>
                <Button variant="secondary">Secondary</Button>
                <Tooltip content="Icon pill">
                  <Button variant="icon" aria-label="Sparkles">
                    <Sparkles className="w-4 h-4" />
                  </Button>
                </Tooltip>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <GlassCard className="p-4 space-y-4">
                <Slider label="Steering sensitivity" value={sliderVal} unit="%" onChange={setSliderVal} />
                <Toggle
                  label="Reduce transparency"
                  description="Switches frosted glass to solid panels"
                  checked={toggleVal}
                  onChange={setToggleVal}
                />
                <Button variant="secondary" onClick={() => setModalOpen(true)}>
                  Open Modal
                </Button>
              </GlassCard>

              <GlassCard className="p-4 flex items-center justify-around">
                <Gauge label="Top speed" value={348} max={370} unit="km/h" />
                <Gauge label="Grip" value={88} max={100} unit="%" accentColor="#34d399" />
                <Gauge label="Aero" value={76} max={100} unit="%" accentColor="#fbbf24" />
              </GlassCard>
            </div>

            <Carousel label="Sample items">
              {[1, 2, 3, 4].map((n) => (
                <GlassCard key={n} interactive className="min-w-[180px] p-4 shrink-0">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[var(--sp-ink)]">
                    <GaugeIcon className="w-4 h-4 text-[var(--sp-accent)]" />
                    <span>Car Slot #{n}</span>
                  </div>
                </GlassCard>
              ))}
            </Carousel>
          </GlassWindow>
        </div>

        <div className="flex justify-center">
          <Toolbar>
            <Button variant="secondary" size="sm" leftIcon={<Sliders className="w-4 h-4" />}>
              Quick Tune
            </Button>
            <Button variant="primary" size="sm" onClick={() => setToastOpen((v) => !v)}>
              Toggle Toast
            </Button>
          </Toolbar>
        </div>

        {toastOpen && <Toast message="Spatial UI telemetry ready" tone="cyan" />}
        <Modal open={modalOpen} title="Spatial Modal" onClose={() => setModalOpen(false)}>
          <p className="text-sm text-[var(--sp-ink-muted)]">
            Translucent frosted modal window with gentle spring entrance.
          </p>
        </Modal>
      </div>
    </div>
  );
};
