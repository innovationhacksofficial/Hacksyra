"use client";

import type { ReactNode } from "react";
import { AlertCircle, Inbox, RefreshCw, Wrench } from "lucide-react";
import { Button } from "./Button";
import { OrbLoader } from "./OrbLoader";

export function Skeleton({ className = "h-4 w-full" }: { className?: string }) {
  const inlineCompact = /\b(h-[1-9]|w-1[0-6]|w-20)\b/.test(className);
  return (
    <div
      className={`flex items-center justify-center rounded-2xl ${
        inlineCompact ? "py-0.5" : "py-10 bg-white/90 border border-[#DCE9FF] w-full"
      } ${className}`}
      role="status"
      aria-live="polite"
    >
      <OrbLoader size={inlineCompact ? "xs" : "md"} label={inlineCompact ? undefined : "Loading..."} />
    </div>
  );
}

export function CardSkeleton({ label = "Loading..." }: { lines?: number; label?: string }) {
  return (
    <div
      className="col-span-full card p-8 sm:p-10 border-[#DCE9FF] flex items-center justify-center"
      role="status"
      aria-busy="true"
    >
      <OrbLoader size="md" label={label} />
    </div>
  );
}

export function ListSkeleton({ label = "Loading..." }: { rows?: number; label?: string }) {
  return (
    <div
      className="col-span-full card p-8 sm:p-10 border-[#DCE9FF] flex items-center justify-center"
      role="status"
      aria-busy="true"
    >
      <OrbLoader size="md" label={label} />
    </div>
  );
}

export function StatSkeleton({ label = "Loading stats..." }: { count?: number; label?: string }) {
  return (
    <div
      className="col-span-full card p-8 sm:p-10 border-[#DCE9FF] flex items-center justify-center"
      role="status"
      aria-busy="true"
    >
      <OrbLoader size="md" label={label} />
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className = "",
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`card p-8 sm:p-12 text-center flex flex-col items-center justify-center ${className}`}>
      <div className="w-12 h-12 rounded-2xl bg-[#EEF4FF] text-[#1565D8] flex items-center justify-center mb-4">
        {icon ?? <Inbox size={22} />}
      </div>
      <h3 className="font-display font-bold text-lg text-slate-900">{title}</h3>
      {description && <p className="text-sm text-slate-500 max-w-md mt-1.5 leading-relaxed">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({
  title = "Something didn't load",
  message,
  onRetry,
}: {
  title?: string;
  message?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="card p-6 sm:p-8 border-red-200 bg-red-50/40 text-center flex flex-col items-center">
      <div className="w-11 h-11 rounded-2xl bg-red-100 text-red-600 flex items-center justify-center mb-3">
        <AlertCircle size={20} />
      </div>
      <h3 className="font-display font-bold text-base text-slate-900">{title}</h3>
      {message && <p className="text-sm text-slate-600 mt-1 max-w-md">{message}</p>}
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry} leftIcon={<RefreshCw size={14} />} className="mt-4">
          Try again
        </Button>
      )}
    </div>
  );
}

export function NotConfigured({
  service,
  hint,
}: {
  service: string;
  hint?: string;
}) {
  return (
    <div className="card p-6 border-amber-200 bg-amber-50/50 flex flex-col sm:flex-row items-start sm:items-center gap-4">
      <div className="w-11 h-11 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
        <Wrench size={20} />
      </div>
      <div className="flex-1">
        <h3 className="font-display font-bold text-sm sm:text-base text-slate-900">
          {service} is not configured in this environment
        </h3>
        <p className="text-xs sm:text-sm text-slate-600 mt-1">
          {hint ?? "Check your .env.local keys (or start the local Firebase emulators with npm run emulators) and see README.md."}
        </p>
      </div>
    </div>
  );
}

