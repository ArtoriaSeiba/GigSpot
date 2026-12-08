import Link from "next/link";
import { AudioLines } from "lucide-react";

export function GigSpotBrand({ href = "/", className = "" }: { href?: string; className?: string }) {
  return (
    <Link href={href} className={`showprint-brand inline-flex min-h-11 shrink-0 items-center gap-2.5 rounded-xl text-xl font-bold tracking-tight text-white transition-colors hover:text-brand-200 ${className}`}>
      <span className="showprint-brand-mark grid size-8 shrink-0 place-items-center rounded-lg border border-brand-300/30 bg-brand-400/15 text-brand-200">
        <AudioLines aria-hidden="true" className="size-4" />
      </span>
      GigSpot
    </Link>
  );
}
