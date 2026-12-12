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
      className={`${variant === "underline" ? "flex border-b-2 border-slate-200 pb-px" : "inline-flex max-w-full bg-gradient-to-r from-[#EEF4FF] via-white to-[#E0F2FE]/80 p-1.5 rounded-full border border-[#B3D1FF]/80 shadow-[0_10px_26px_-12px_rgba(21,101,216,0.28),inset_0_1px_0_rgba(255,255,255,0.9)]"} items-center gap-1.5 overflow-x-auto scrollbar-none ${className}`}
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
            className={`relative overflow-hidden shrink-0 inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-bold ${variant === "pill" ? "rounded-full" : "rounded-xl"} transition-all duration-200 min-h-[40px] whitespace-nowrap cursor-pointer active:scale-[0.97] ${
              active
                ? variant === "underline"
                  ? "text-[#1565D8] border-b-2 border-[#1565D8]"
                  : "text-white bg-gradient-to-r from-[#0936C4] via-[#1565D8] to-[#0EA5E9] shadow-[0_8px_20px_-6px_rgba(21,101,216,0.55),inset_0_1px_0_rgba(255,255,255,0.42)] ring-1 ring-inset ring-white/30"
                : variant === "underline"
                  ? "text-slate-600 hover:text-[#1565D8] hover:bg-[#EEF4FF]/60"
                  : "text-slate-700 hover:text-[#1565D8] hover:bg-white hover:shadow-[0_4px_12px_-4px_rgba(21,101,216,0.18)]"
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
