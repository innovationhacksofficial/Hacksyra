"use client";

import Image from "next/image";
import { useState } from "react";
import { UploadCloud, X, Plus, RefreshCw } from "lucide-react";
import { uploadToStorage } from "@/lib/storage/upload";

export function ChipInput({
  label,
  values,
  onChange,
  placeholder,
  max = 12,
  hint,
}: {
  label: string;
  values: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  max?: number;
  hint?: string;
}) {
  const [text, setText] = useState("");

  function add() {
    const clean = text.trim();
    if (!clean || values.includes(clean) || values.length >= max) return;
    onChange([...values, clean]);
    setText("");
  }

  return (
    <div className="form-field">
      <label className="label">{label}</label>
      <div className="flex gap-2">
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              add();
            }
          }}
          placeholder={placeholder ?? "Type and press Enter"}
          className="input flex-1"
        />
        <button
          type="button"
          onClick={add}
          className="inline-flex items-center gap-1.5 px-4 rounded-xl bg-gradient-to-r from-[#1565D8] to-[#0284C7] hover:from-[#1254B8] hover:to-[#0369A1] text-white text-xs font-bold shadow-xs hover:shadow-md transition-all cursor-pointer shrink-0"
        >
          <Plus size={14} /> Add
        </button>
      </div>
      {values.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {values.map((v) => (
            <span
              key={v}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#EEF4FF] text-[#1565D8] text-xs font-semibold border border-[#DCE9FF]"
            >
              {v}
              <button
                type="button"
                onClick={() => onChange(values.filter((x) => x !== v))}
                aria-label={`Remove ${v}`}
                className="hover:text-red-600 cursor-pointer"
              >
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      )}
      {hint && <p className="text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

export function ImageUploader({
  label,
  ratio,
  storagePath,
  value,
  onChange,
  aspect = "aspect-[16/9]",
  compact = false,
  hint,
}: {
  label: string;
  ratio?: string;
  storagePath: string;
  value?: string;
  onChange: (url: string | undefined) => void;
  aspect?: string;
  compact?: boolean;
  hint?: string;
}) {
  const [progress, setProgress] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErr(null);
    setProgress(0);
    try {
      const res = await uploadToStorage(`${storagePath}/${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`, file, {
        maxMb: 8,
        accept: ["image/"],
        onProgress: setProgress,
      });
      onChange(res.url);
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : "Upload failed");
    } finally {
      setProgress(null);
      e.target.value = "";
    }
  }

  return (
    <div className="form-field">
      <div className="flex items-center justify-between gap-2">
        <span className="label !mb-0">{label}</span>
        {ratio && (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#EEF4FF] border border-[#DCE9FF] text-[#1565D8] text-[10px] font-extrabold uppercase tracking-wider shrink-0">
            {ratio}
          </span>
        )}
      </div>
      {value ? (
        compact ? (
          <div className="flex items-center gap-3 p-2.5 rounded-2xl border border-slate-200 bg-white">
            <div className="relative w-16 h-16 rounded-xl overflow-hidden border border-slate-200 bg-slate-50 shrink-0">
              <Image src={value} alt={label} fill className="object-contain p-1" />
            </div>
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#EEF4FF] hover:bg-[#DCE9FF] text-[#1565D8] text-xs font-bold cursor-pointer transition-colors">
                <RefreshCw size={12} /> {progress != null ? `${progress}%` : "Replace"}
                <input type="file" accept="image/*" className="sr-only" onChange={handleFile} disabled={progress != null} />
              </label>
              <button
                type="button"
                onClick={() => onChange(undefined)}
                aria-label={`Remove ${label}`}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-red-50 hover:bg-red-100 text-red-600 text-xs font-bold cursor-pointer transition-colors"
              >
                <X size={12} /> Remove
              </button>
            </div>
          </div>
        ) : aspect === "aspect-square" ? (
          <div className="min-h-[160px] w-full rounded-2xl border border-[#DCE9FF] bg-[#F8FBFF] p-4 flex items-center gap-4">
            <div className="relative w-28 h-28 sm:w-32 sm:h-32 aspect-square rounded-2xl overflow-hidden border border-slate-200 bg-white shrink-0 shadow-xs">
              <Image src={value} alt={label} fill className="object-contain p-1" />
            </div>
            <div className="min-w-0 flex-1 space-y-2.5">
              <div>
                <p className="text-xs font-bold text-slate-900">Active {label}</p>
                <p className="text-[11px] text-slate-500">
                  {ratio ? `Formatted at ${ratio}` : "1:1 square preview"}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white hover:bg-[#EEF4FF] border border-[#DCE9FF] text-[#1565D8] text-xs font-bold shadow-xs cursor-pointer transition-colors">
                  <RefreshCw size={12} /> {progress != null ? `${progress}%` : "Replace"}
                  <input type="file" accept="image/*" className="sr-only" onChange={handleFile} disabled={progress != null} />
                </label>
                <button
                  type="button"
                  onClick={() => onChange(undefined)}
                  aria-label={`Remove ${label}`}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-red-50 hover:bg-red-100 text-red-600 text-xs font-bold cursor-pointer transition-colors"
                >
                  <X size={12} /> Remove
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className={`relative ${aspect === "aspect-[16/9]" ? "aspect-video" : aspect} w-full rounded-2xl overflow-hidden border border-slate-200 bg-white group`}>
            <Image src={value} alt={label} fill className="object-contain" />
            <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
              <label className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white/90 hover:bg-white text-slate-800 text-[11px] font-bold shadow-xs cursor-pointer transition-colors">
                <RefreshCw size={11} /> {progress != null ? `${progress}%` : "Replace"}
                <input type="file" accept="image/*" className="sr-only" onChange={handleFile} disabled={progress != null} />
              </label>
              <button
                type="button"
                onClick={() => onChange(undefined)}
                aria-label={`Remove ${label}`}
                className="w-7 h-7 rounded-full bg-slate-900/80 text-white flex items-center justify-center hover:bg-red-600 transition-colors cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>
          </div>
        )
      ) : (
        <label
          className={`flex items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-200 hover:border-[#1565D8]/60 bg-slate-50/70 hover:bg-[#EEF4FF]/30 cursor-pointer transition-colors text-center ${
            compact ? "px-4 py-3.5 flex-row" : aspect === "aspect-[16/9]" ? "p-6 flex-col aspect-video" : "p-6 flex-col h-40"
          }`}
        >
          <UploadCloud size={20} className="text-[#1565D8] shrink-0" />
          <span className="text-xs font-semibold text-slate-700">
            {progress != null
              ? `Uploading... ${progress}%`
              : `Click to upload ${label.toLowerCase()} (PNG, JPG, WebP ≤ 8 MB)`}
          </span>
          {ratio && !compact && progress == null && (
            <span className="text-[11px] font-semibold text-[#1565D8]">Recommended ratio: {ratio}</span>
          )}
          {progress != null && (
            <div className="w-32 progress-bar">
              <div className="progress-fill" style={{ width: `${progress}%` }} />
            </div>
          )}
          <input type="file" accept="image/*" className="sr-only" onChange={handleFile} disabled={progress != null} />
        </label>
      )}
      {err && <p className="text-xs text-red-600 font-medium">{err}</p>}
      {hint && !err && <p className="text-xs text-slate-500">{hint}</p>}
    </div>
  );
}
