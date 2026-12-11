"use client";

import type { ReactNode } from "react";

export type TabItem = {
  id: string;
  label: string;
  icon?: ReactNode;
  badge?: string | number;
};

export function Tabs({
  items,
  value,
  onChange,
  variant = "pill",
  className = "",
}: {
  items: TabItem[];
  value: string;
  onChange: (id: string) => void;
  variant?: "pill" | "underline";
  className?: string;
}) {
  return (
    <div
      role="tablist"
      className={`${variant === "underline" ? "flex border-b-2 border-slate-200 pb-px" : "inline-flex max-w-full bg-gradient-to-r from-[#EEF4FF] via-white to-[#E0F2FE]/80 p-1.5 rounded-full border border-[#B3D1FF]/80 shadow-[0_8px_20px_-12px_rgba(21,101,216,0.22)]"} items-center gap-1.5 overflow-x-auto scrollbar-none ${className}`}
    >
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            role="tab"
            type="button"
            aria-selected={active}
            onClick={() => onChange(item.id)}
            className={`relative shrink-0 inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-bold ${variant === "pill" ? "rounded-full" : "rounded-xl"} transition-colors duration-150 min-h-[40px] whitespace-nowrap cursor-pointer active:scale-[0.98] ${
              active
                ? variant === "underline"
                  ? "text-[#1565D8] border-b-2 border-[#1565D8]"
                  : "text-white bg-gradient-to-r from-[#1565D8] via-[#0EA5E9] to-[#0284C7] shadow-[0_6px_16px_-6px_rgba(21,101,216,0.45)] ring-1 ring-inset ring-white/30"
                : variant === "underline"
                  ? "text-slate-600 hover:text-[#1565D8] hover:bg-[#EEF4FF]/60"
                  : "text-slate-700 hover:text-[#1565D8] hover:bg-white"
            }`}
          >
            <span className="relative z-10 inline-flex items-center gap-1.5">
              {item.icon}
              <span>{item.label}</span>
              {item.badge !== undefined && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[11px] font-extrabold tabular-nums ${
                    active && variant === "pill"
                      ? "bg-white/20 text-white"
                      : active
                        ? "bg-[#EEF4FF] text-[#1565D8]"
                        : "bg-slate-200/80 text-slate-700"
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
