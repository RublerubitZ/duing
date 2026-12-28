import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';

import { toRoute } from '@/app/_lib/route';

export function AssemblyBackLink({ href, label }: { href: `/${string}`; label: string }) {
  return (
    <Link
      href={toRoute(href)}
      className="-ml-1.5 inline-flex min-h-11 items-center gap-0.5 text-[14px] font-semibold text-charcoal-2 hover:text-ink"
    >
      <ChevronLeft size={18} aria-hidden />
      {label}
    </Link>
  );
}
