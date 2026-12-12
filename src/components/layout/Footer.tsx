import React from 'react';
import { Box, Mail } from 'lucide-react';

export function Footer() {
  return (
    <footer className="border-t border-stone-200 bg-stone-950 text-stone-300">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:grid-cols-3 sm:px-6 lg:px-8">
        <div>
          <div className="flex items-center gap-2 text-white">
            <Box className="h-5 w-5" />
            <span className="text-base font-semibold tracking-tight">ARSpace</span>
          </div>
          <p className="mt-3 max-w-xs text-xs leading-relaxed text-stone-400">
            Phase 1 AR Product Placement Demo powered by Next.js, Tailwind CSS,
            and Google model-viewer.
          </p>
        </div>

        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
            About ARSpace
          </h3>
          <ul className="mt-3 space-y-2 text-xs text-stone-400">
            <li>
              <a href="#home" className="transition hover:text-white">
                Home
              </a>
            </li>
            <li>
              <a href="#products" className="transition hover:text-white">
                Product Catalogue
              </a>
            </li>
            <li>
              <a href="#about" className="transition hover:text-white">
                How AR Placement Works
              </a>
            </li>
          </ul>
        </div>

        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
            Contact
          </h3>
          <div className="mt-3 space-y-2 text-xs text-stone-400">
            <p className="flex items-center gap-2">
              <Mail className="h-3.5 w-3.5" />
              <span>hello@arspace.demo</span>
            </p>
            <p>San Francisco, CA • Phase 1 MVP</p>
          </div>
        </div>
      </div>

      <div className="border-t border-stone-800/80">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 py-5 text-xs text-stone-500 sm:flex-row sm:px-6 lg:px-8">
          <p>© {new Date().getFullYear()} ARSpace. All rights reserved.</p>
          <p>Demo catalogue with GLB &amp; Quick Look AR support.</p>
        </div>
      </div>
    </footer>
  );
}
