import React, { useRef, useState } from 'react';
import {
  Database,
  Download,
  FileSpreadsheet,
  Layers,
  Upload,
} from 'lucide-react';
import { getSampleOrganizerCSV, loadOrganizerDataset } from '../engine/csvLoader';
import { DatasetPack } from '../types/mulecourt';

interface DatasetSwitcherBarProps {
  activePack: DatasetPack;
  onSelectBuiltinPack: (packId: 'demo-16' | 'scale-180-split') => void;
  onLoadCustomPack: (pack: DatasetPack, rawFile?: { filename: string; content: string }) => void;
}

export const DatasetSwitcherBar: React.FC<DatasetSwitcherBarProps> = ({
  activePack,
  onSelectBuiltinPack,
  onLoadCustomPack,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isParsing, setIsParsing] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    setIsParsing(true);
    try {
      const text = await file.text();
      const pack = loadOrganizerDataset(text, file.name);
      onLoadCustomPack(pack, { filename: file.name, content: text });
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Failed to parse uploaded file.'
      );
    } finally {
      setIsParsing(false);
      e.target.value = '';
    }
  };

  const handleDownloadSampleCsv = () => {
    const blob = new Blob([getSampleOrganizerCSV()], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'organizer-sample-transfers.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mc-card w-full max-w-full min-w-0 rounded-2xl px-3 sm:px-4 py-3 mb-5 flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 mr-1">
          <Database className="w-3.5 h-3.5 text-emerald-400" />
          Dataset Source:
        </span>

        <button
          onClick={() => onSelectBuiltinPack('demo-16')}
          className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
            activePack.id === 'demo-16'
              ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50'
              : 'bg-slate-950/70 text-slate-400 border-slate-800 hover:text-slate-200'
          }`}
        >
          1. Core Demo Graph (16 Accounts)
        </button>

        <button
          onClick={() => onSelectBuiltinPack('scale-180-split')}
          className={`px-3 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-1.5 transition-all cursor-pointer ${
            activePack.id === 'scale-180-split'
              ? 'bg-sky-500/20 text-sky-200 border-sky-400/50'
              : 'bg-slate-950/70 text-slate-400 border-slate-800 hover:text-slate-200'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          2. 180-Account Time-Split Benchmark
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,.json"
          onChange={handleFileChange}
          className="hidden"
        />
        <button
          onClick={() => fileInputRef.current?.click()}
          disabled={isParsing}
          aria-label="Upload organizer CSV or JSON dataset"
          className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-violet-500/40 bg-violet-500/15 hover:bg-violet-500/25 disabled:opacity-50 text-violet-200 flex items-center gap-1.5 transition-all cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5" />
          {isParsing ? 'Parsing file...' : 'Upload Organizer CSV / JSON'}
        </button>

        <button
          onClick={handleDownloadSampleCsv}
          className="px-2.5 py-1.5 rounded-xl text-[11px] font-medium border border-slate-800 bg-slate-950/70 hover:bg-slate-800 text-slate-300 flex items-center gap-1 cursor-pointer"
          title="Download sample Organizer CSV template to test uploading"
        >
          <Download className="w-3 h-3" />
          <FileSpreadsheet className="w-3 h-3 text-emerald-400" />
          Sample CSV
        </button>
      </div>

      <div className="text-[11px] text-slate-400 flex items-center gap-2">
        <span className="font-mono text-slate-300">
          {activePack.accounts.filter((a) => a.inDataset).length} accounts ·{' '}
          {activePack.transactions.length} transfers
        </span>
        {activePack.isTimeSplit && (
          <span className="px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-sky-300 font-semibold">
            Time-Split Active
          </span>
        )}
      </div>

      {uploadError && (
        <div
          role="alert"
          className="w-full text-xs text-rose-300 bg-rose-950/40 border border-rose-500/40 rounded-lg px-3 py-1.5"
        >
          Upload Error: {uploadError}
        </div>
      )}
    </div>
  );
};
