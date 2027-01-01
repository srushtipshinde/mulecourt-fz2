import React from 'react';
import {
  ChevronLeft,
  ChevronRight,
  PlayCircle,
  RotateCcw,
  X,
} from 'lucide-react';

export interface GuidedDemoStep {
  title: string;
  durationSec: number;
  note: string;
}

export const GUIDED_DEMO_STEPS: GuidedDemoStep[] = [
  {
    title: '1. Alert Queue & Complaint',
    durationSec: 20,
    note: 'Simulated demo: Rs 50,000 NCRP complaint flows from ACC-VICTIM-01. Compare honest look-alikes against camouflage mules.',
  },
  {
    title: '2. Money Trail & Cross-Bank Gap',
    durationSec: 35,
    note: 'Graph view shows hops through ACC-MULE-A -> B -> C1/C2 -> D1, stopping at the off-dataset EXT-BANK-GAP boundary.',
  },
  {
    title: '3. Prosecutor vs Defence (ACC-MULE-B)',
    durationSec: 35,
    note: 'Risk 98/100, U=100% unexplained. Tri-accounting certain range: Rs 40,000-50,000 onward, Rs 0-10,000 in account, lien Rs 7,143.',
  },
  {
    title: '4. One Question (ACC-CHIT-01)',
    durationSec: 30,
    note: 'Chit-fund sits at Review (U=100%) only because its member roster is unverified. One check can resolve the entire account.',
  },
  {
    title: '5. Verify Roster Live',
    durationSec: 30,
    note: 'Simulated verification of CORR-CHIT-ROSTER drops U from 100% to 0%, flips verdict Review -> Clear, and writes an audit entry.',
  },
  {
    title: '6. Precision Lien Plan',
    durationSec: 30,
    note: 'Legacy full freeze locks Rs 1,46,500; MuleCourt holds Rs 37,529 (traced only, Rs 0 where untraced) — Rs 1,08,971 not held.',
  },
];

interface GuidedDemoBarProps {
  activeStep: number | null;
  onStart: () => void;
  onStepChange: (stepIndex: number) => void;
  onReset: () => void;
  onClose: () => void;
}

export const GuidedDemoBar: React.FC<GuidedDemoBarProps> = ({
  activeStep,
  onStart,
  onStepChange,
  onReset,
  onClose,
}) => {
  if (activeStep === null) {
    return (
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onStart}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 text-xs font-semibold text-emerald-200 transition-colors cursor-pointer"
        >
          <PlayCircle className="w-4 h-4 text-emerald-300" />
          Start 3-Min Guided Demo (simulated)
        </button>
        <span className="text-[11px] text-slate-500">
          6 steps · complaint → trace → defence → verify proof → lien plan
        </span>
      </div>
    );
  }

  const step = GUIDED_DEMO_STEPS[activeStep];
  const totalSec = GUIDED_DEMO_STEPS.reduce((s, x) => s + x.durationSec, 0);

  return (
    <div
      className="mc-card rounded-2xl px-4 py-3 mb-4 border-emerald-500/40 bg-gradient-to-r from-emerald-950/35 via-slate-900/90 to-slate-950/90"
      role="region"
      aria-label="Guided 3-minute demo"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
            Guided Demo · Simulated
          </span>
          <span className="text-xs font-bold text-white">{step.title}</span>
          <span className="text-[11px] font-mono text-slate-400">
            ({step.durationSec}s · {totalSec}s total)
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onStepChange(Math.max(0, activeStep - 1))}
            disabled={activeStep === 0}
            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs text-slate-200 inline-flex items-center gap-1 cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" /> Back
          </button>
          <button
            type="button"
            onClick={() =>
              onStepChange(Math.min(GUIDED_DEMO_STEPS.length - 1, activeStep + 1))
            }
            disabled={activeStep === GUIDED_DEMO_STEPS.length - 1}
            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
          >
            Next <ChevronRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onReset}
            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 inline-flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3 text-emerald-400" /> Reset
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close guided demo"
            className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <p className="text-xs text-slate-300 mt-2 leading-relaxed">{step.note}</p>

      <div className="mt-2.5 flex gap-1">
        {GUIDED_DEMO_STEPS.map((s, idx) => (
          <button
            key={s.title}
            type="button"
            onClick={() => onStepChange(idx)}
            aria-label={`Go to ${s.title}`}
            className={`h-1.5 flex-1 rounded-full transition-colors cursor-pointer ${
              idx <= activeStep ? 'bg-emerald-400' : 'bg-slate-800'
            }`}
          />
        ))}
      </div>
    </div>
  );
};
