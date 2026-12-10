"use client";

import { useId, type ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";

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
  const layoutId = useId();
  const reduced = useReducedMotion();

  return (
    <div
      role="tablist"
      className={`${variant === "underline" ? "flex border-b-2 border-slate-200 pb-px" : "inline-flex max-w-full bg-gradient-to-r from-[#EEF4FF]/95 via-white to-[#E0F2FE]/80 p-1.5 rounded-full border border-[#B3D1FF]/80 shadow-[0_10px_28px_-14px_rgba(21,101,216,0.28)]"} items-center gap-1.5 overflow-x-auto scrollbar-none ${className}`}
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
            className={`relative shrink-0 inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-bold ${variant === "pill" ? "rounded-full" : "rounded-xl"} transition-all duration-200 min-h-[40px] whitespace-nowrap cursor-pointer active:scale-[0.97] ${
              active
                ? variant === "underline"
                  ? "text-[#1565D8]"
                  : "text-white"
                : variant === "underline"
                  ? "text-slate-600 hover:text-[#1565D8] hover:bg-[#EEF4FF]/60"
                  : "text-slate-700 hover:text-[#1565D8] hover:bg-white hover:shadow-[0_4px_12px_-4px_rgba(21,101,216,0.22)] hover:-translate-y-0.5"
            }`}
          >
            {active && variant === "pill" && (
              <motion.span
                layoutId={`tab-pill-${layoutId}`}
                transition={{ duration: reduced ? 0.01 : 0.22, ease: [0.22, 1, 0.36, 1] }}
                className="absolute inset-0 bg-gradient-to-r from-[#1565D8] via-[#0EA5E9] to-[#0284C7] rounded-full shadow-[0_10px_22px_-6px_rgba(21,101,216,0.55)] ring-1 ring-inset ring-white/30"
              />
            )}
            {active && variant === "underline" && (
              <motion.span
                layoutId={`tab-line-${layoutId}`}
                transition={{ duration: reduced ? 0.01 : 0.22, ease: [0.22, 1, 0.36, 1] }}
                className="absolute left-2 right-2 bottom-0 h-0.5 bg-[#1565D8] rounded-full"
              />
            )}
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

