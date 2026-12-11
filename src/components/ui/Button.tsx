"use client";

import Link from "next/link";
import { forwardRef, type ReactNode } from "react";
import { Loader2 } from "lucide-react";

type Variant = "primary" | "secondary" | "outline" | "ghost" | "danger" | "aqua";
type Size = "sm" | "md" | "lg" | "icon";

const VARIANT: Record<Variant, string> = {
  primary:
    "bg-gradient-to-r from-[#0B3FD9] via-[#1A5CFF] to-[#0EA5E9] border border-[#1565D8]/60 text-white " +
    "shadow-[0_10px_24px_-6px_rgba(26,92,255,0.55),inset_0_1px_0_rgba(255,255,255,0.34)] " +
    "hover:-translate-y-0.5 hover:from-[#0832B3] hover:via-[#1552E0] hover:to-[#0284C7] " +
    "hover:shadow-[0_16px_32px_-6px_rgba(26,92,255,0.68),inset_0_1px_0_rgba(255,255,255,0.42)] " +
    "focus-visible:ring-[#1565D8]",
  secondary:
    "bg-gradient-to-b from-white to-[#F4F8FF] border-2 border-[#DCE9FF] text-slate-900 " +
    "shadow-[0_4px_12px_-2px_rgba(15,23,42,0.06),inset_0_-1px_0_rgba(21,101,216,0.06)] " +
    "hover:-translate-y-0.5 hover:from-[#EEF4FF] hover:to-white hover:border-[#1565D8] hover:text-[#1565D8] " +
    "hover:shadow-[0_10px_22px_-6px_rgba(21,101,216,0.24)] focus-visible:ring-[#1565D8]",
  outline:
    "border-2 border-[#1A5CFF] text-[#1565D8] bg-white " +
    "shadow-[0_4px_14px_-4px_rgba(21,101,216,0.16)] " +
    "hover:-translate-y-0.5 hover:bg-gradient-to-r hover:from-[#EEF4FF] hover:to-white hover:border-[#0B3FD9] hover:text-[#0B3FD9] " +
    "hover:shadow-[0_10px_22px_-6px_rgba(21,101,216,0.28)] focus-visible:ring-[#1565D8]",
  ghost: "text-slate-700 hover:text-[#1565D8] hover:bg-[#EEF4FF]/80 focus-visible:ring-slate-400",
  danger:
    "bg-gradient-to-r from-red-600 to-rose-600 border border-red-700 text-white " +
    "shadow-[0_8px_20px_-5px_rgba(220,38,38,0.45),inset_0_1px_0_rgba(255,255,255,0.25)] " +
    "hover:-translate-y-0.5 hover:from-red-700 hover:to-rose-700 focus-visible:ring-red-600",
  aqua:
    "bg-gradient-to-r from-[#0284C7] via-[#0EA5E9] to-[#06B6D4] border border-[#0369A1]/60 text-white " +
    "shadow-[0_8px_20px_-5px_rgba(2,132,199,0.48),inset_0_1px_0_rgba(255,255,255,0.3)] " +
    "hover:-translate-y-0.5 hover:from-[#0369A1] hover:to-[#0891B2] hover:shadow-[0_12px_26px_-5px_rgba(2,132,199,0.6)] focus-visible:ring-[#0284C7]",
};

const SIZE: Record<Size, string> = {
  sm: "px-4 py-1.5 text-xs rounded-full min-h-[36px]",
  md: "px-6 py-2.5 text-sm rounded-full min-h-[44px]",
  lg: "px-7 py-3.5 text-base rounded-full min-h-[50px] tracking-tight",
  icon: "w-10 h-10 p-0 rounded-full",
};

const BASE =
  "inline-flex items-center justify-center gap-2 font-extrabold transition-[transform,background-color,border-color,color] duration-150 ease-out select-none cursor-pointer " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 active:translate-y-0 active:scale-[0.98] " +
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

