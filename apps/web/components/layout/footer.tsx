import Link from 'next/link';

export function Footer() {
  return (
    <footer className="w-full border-t border-zinc-800 bg-zinc-950 py-12 text-zinc-400">
      <div className="container mx-auto max-w-7xl px-4 sm:px-6">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-4">
          {/* Brand Info */}
          <div className="space-y-3">
            <div className="flex items-center space-x-2">
              <span className="font-mono text-lg font-bold tracking-wider text-white">HOPPY</span>
              <span className="inline-block h-2 w-2 rounded-full bg-green-500" />
            </div>
            <p className="text-xs leading-relaxed text-zinc-400">
              The high-performance, polyglot microservice discovery platform for hobbies and local
              events.
            </p>
            <p className="text-[11px] text-zinc-500">
              High-contrast minimalism with zero gradients.
            </p>
          </div>

          {/* Discovery Links */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
              Discover
            </h4>
            <ul className="space-y-2 text-xs">
              <li>
                <Link href="/events" className="hover:text-green-400 transition-colors">
                  Upcoming Events
                </Link>
              </li>
              <li>
                <Link href="/hobbies" className="hover:text-green-400 transition-colors">
                  Hobby Catalog
                </Link>
              </li>
              <li>
                <Link href="/events/create" className="hover:text-green-400 transition-colors">
                  Host an Event
                </Link>
              </li>
              <li>
                <Link href="/onboarding" className="hover:text-green-400 transition-colors">
                  Personalized Matching
                </Link>
              </li>
            </ul>
          </div>

          {/* Architecture & Tech */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
              Engineered With
            </h4>
            <ul className="space-y-1.5 text-xs text-zinc-500">
              <li>Next.js 15 & React 19</li>
              <li>Tailwind CSS & shadcn/ui</li>
              <li>Python 3.12 TF-IDF Matching</li>
              <li>PostgreSQL & MongoDB</li>
              <li>Redis & RabbitMQ Bus</li>
            </ul>
          </div>

          {/* Status & Observability */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
              Platform Status
            </h4>
            <div className="space-y-2 text-xs">
              <div className="flex items-center space-x-2">
                <span className="h-2 w-2 rounded-full bg-green-500" />
                <span className="text-zinc-300">All 7 Services Operational</span>
              </div>
              <p className="text-[11px] text-zinc-500">Gateway Edge: Port 3000</p>
              <p className="text-[11px] text-zinc-500">Observability: Prometheus + Jaeger</p>
            </div>
          </div>
        </div>

        <div className="mt-8 flex flex-col items-center justify-between border-t border-zinc-900 pt-6 text-xs text-zinc-500 sm:flex-row">
          <p>© {new Date().getFullYear()} Hoppy Platform. MIT License.</p>
          <p className="mt-2 sm:mt-0">Strict Zero-Gradient Design Standard.</p>
        </div>
      </div>
    </footer>
  );
}
