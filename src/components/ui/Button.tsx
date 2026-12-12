"use client";

import Link from "next/link";
import { forwardRef, type ReactNode } from "react";
import { Loader2 } from "lucide-react";

type Variant = "primary" | "secondary" | "outline" | "ghost" | "danger" | "aqua";
type Size = "sm" | "md" | "lg" | "icon";

const VARIANT: Record<Variant, string> = {
  primary:
    "bg-gradient-to-r from-[#0936C4] via-[#1565D8] to-[#0EA5E9] border border-[#1D4ED8]/70 text-white " +
    "shadow-[0_10px_24px_-6px_rgba(21,101,216,0.58),inset_0_1px_0_rgba(255,255,255,0.44),inset_0_-2px_0_rgba(9,54,196,0.28)] " +
    "hover:-translate-y-0.5 hover:from-[#072B9E] hover:via-[#1252B3] hover:to-[#0284C7] " +
    "hover:shadow-[0_16px_34px_-6px_rgba(21,101,216,0.72),0_0_0_3px_rgba(21,101,216,0.14),inset_0_1px_0_rgba(255,255,255,0.52)] " +
    "before:content-[''] before:pointer-events-none before:absolute before:inset-y-0 before:-left-1/3 before:w-1/3 before:-skew-x-12 " +
    "before:bg-gradient-to-r before:from-transparent before:via-white/30 before:to-transparent before:transition-transform before:duration-500 hover:before:translate-x-[420%] " +
    "focus-visible:ring-[#1565D8]",
  secondary:
    "bg-gradient-to-b from-white via-[#F9FBFF] to-[#EEF4FF] border border-[#B3D1FF]/90 text-slate-900 " +
    "shadow-[0_4px_14px_-4px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.9),inset_0_-1px_0_rgba(21,101,216,0.08)] " +
    "hover:-translate-y-0.5 hover:from-[#EEF4FF] hover:via-[#F8FBFF] hover:to-white hover:border-[#1565D8] hover:text-[#1565D8] " +
    "hover:shadow-[0_12px_24px_-6px_rgba(21,101,216,0.26),0_0_0_3px_rgba(21,101,216,0.1)] focus-visible:ring-[#1565D8]",
  outline:
    "border-2 border-[#1A5CFF]/80 text-[#1565D8] bg-white/95 " +
    "shadow-[0_4px_14px_-4px_rgba(21,101,216,0.18),inset_0_1px_0_rgba(255,255,255,0.9)] " +
    "hover:-translate-y-0.5 hover:bg-gradient-to-r hover:from-[#1565D8] hover:to-[#0EA5E9] hover:border-transparent hover:text-white " +
    "hover:shadow-[0_12px_26px_-6px_rgba(21,101,216,0.45)] focus-visible:ring-[#1565D8]",
  ghost:
    "text-slate-700 hover:text-[#1565D8] hover:bg-[#EEF4FF]/90 hover:-translate-y-0.5 focus-visible:ring-slate-400",
  danger:
    "bg-gradient-to-r from-red-600 via-rose-600 to-red-500 border border-red-700/80 text-white " +
    "shadow-[0_10px_22px_-6px_rgba(220,38,38,0.48),inset_0_1px_0_rgba(255,255,255,0.32),inset_0_-2px_0_rgba(153,27,27,0.28)] " +
    "hover:-translate-y-0.5 hover:from-red-700 hover:via-rose-700 hover:to-red-600 hover:shadow-[0_14px_28px_-6px_rgba(220,38,38,0.62)] " +
    "before:content-[''] before:pointer-events-none before:absolute before:inset-y-0 before:-left-1/3 before:w-1/3 before:-skew-x-12 " +
    "before:bg-gradient-to-r before:from-transparent before:via-white/25 before:to-transparent before:transition-transform before:duration-500 hover:before:translate-x-[420%] " +
    "focus-visible:ring-red-600",
  aqua:
    "bg-gradient-to-r from-[#0284C7] via-[#0EA5E9] to-[#06B6D4] border border-[#0369A1]/60 text-white " +
    "shadow-[0_10px_24px_-6px_rgba(2,132,199,0.52),inset_0_1px_0_rgba(255,255,255,0.4),inset_0_-2px_0_rgba(3,105,161,0.26)] " +
    "hover:-translate-y-0.5 hover:from-[#0369A1] hover:via-[#0284C7] hover:to-[#0891B2] " +
    "hover:shadow-[0_14px_30px_-6px_rgba(2,132,199,0.66),0_0_0_3px_rgba(14,165,233,0.16)] " +
    "before:content-[''] before:pointer-events-none before:absolute before:inset-y-0 before:-left-1/3 before:w-1/3 before:-skew-x-12 " +
    "before:bg-gradient-to-r before:from-transparent before:via-white/30 before:to-transparent before:transition-transform before:duration-500 hover:before:translate-x-[420%] " +
    "focus-visible:ring-[#0284C7]",
};

const SIZE: Record<Size, string> = {
  sm: "px-4 py-1.5 text-xs rounded-full min-h-[36px]",
  md: "px-6 py-2.5 text-sm rounded-full min-h-[44px]",
  lg: "px-7 py-3.5 text-base rounded-full min-h-[50px] tracking-tight",
  icon: "w-10 h-10 p-0 rounded-full",
};

const BASE =
  "relative overflow-hidden inline-flex items-center justify-center gap-2 font-extrabold transition-all duration-200 ease-out select-none cursor-pointer " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 active:translate-y-0 active:scale-[0.97] " +
  "disabled:opacity-50 disabled:pointer-events-none";

export type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  href?: string;
  target?: string;
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", size = "md", loading, leftIcon, rightIcon, href, target, className = "", children, disabled, type = "button", ...rest },
  ref
) {
  const cls = `${BASE} ${VARIANT[variant]} ${SIZE[size]} ${className}`;
  const inner = (
    <>
      {loading ? <Loader2 size={16} className="animate-spin shrink-0" /> : leftIcon}
      {children}
      {!loading && rightIcon}
    </>
  );

  if (href && !disabled && !loading) {
    return (
      <Link href={href} target={target} prefetch={target ? undefined : true} className={cls}>
        {inner}
      </Link>
    );
  }
  return (
    <button ref={ref} type={type} disabled={disabled || loading} className={cls} {...rest}>
      {inner}
    </button>
  );
});

