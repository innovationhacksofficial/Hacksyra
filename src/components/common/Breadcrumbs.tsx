import Link from "next/link";
import { ChevronRight } from "lucide-react";

export type BreadcrumbItem = {
  name: string;
  path?: string;
};

export function Breadcrumbs({ items, className = "" }: { items: BreadcrumbItem[]; className?: string }) {
  return (
    <nav aria-label="Breadcrumb" className={`flex flex-wrap items-center gap-1.5 text-xs text-slate-500 ${className}`}>
      {items.map((item, idx) => {
        const isLast = idx === items.length - 1;
        return (
          <span key={`${item.name}-${idx}`} className="inline-flex items-center gap-1.5 min-w-0">
            {idx > 0 && <ChevronRight size={12} className="text-slate-300 shrink-0" aria-hidden="true" />}
            {item.path && !isLast ? (
              <Link
                href={item.path}
                className="font-medium text-slate-600 hover:text-[#1565D8] transition-colors truncate"
              >
                {item.name}
              </Link>
            ) : (
              <span className="font-semibold text-slate-800 truncate" aria-current={isLast ? "page" : undefined}>
                {item.name}
              </span>
            )}
          </span>
        );
      })}
    </nav>
  );
}
