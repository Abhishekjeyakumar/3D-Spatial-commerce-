import React from 'react';
import { Camera, Layers, Ruler } from 'lucide-react';

export function AboutSection() {
  return (
    <section
      id="about"
      className="border-t border-stone-200/80 bg-white py-14 sm:py-20"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-widest text-stone-500">
            About ARSpace
          </p>
          <h2 className="mt-1.5 text-2xl font-semibold tracking-tight text-stone-950 sm:text-3xl">
            Built for Confident Spatial Shopping
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-stone-600 sm:text-base">
            ARSpace removes the guesswork from online furniture and workspace
            shopping by launching native Augmented Reality placement straight from
            the product catalogue.
          </p>
        </div>

        <div className="mt-10 grid gap-6 sm:grid-cols-3">
          <div className="rounded-2xl border border-stone-200/80 bg-stone-50/70 p-6">
            <Camera className="h-5 w-5 text-stone-900" />
            <h3 className="mt-4 text-sm font-semibold text-stone-950">
              Direct Camera Launch
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-stone-600">
              No app installs or detour screens. Tap &ldquo;View in Your
              Space&rdquo; to open WebXR, Google Scene Viewer, or Apple Quick Look.
            </p>
          </div>

          <div className="rounded-2xl border border-stone-200/80 bg-stone-50/70 p-6">
            <Ruler className="h-5 w-5 text-stone-900" />
            <h3 className="mt-4 text-sm font-semibold text-stone-950">
              Real-World Dimensions
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-stone-600">
              Every GLB asset is authored and locked to true metric dimensions so
              you can check clearance against sofas, desks, and walls.
            </p>
          </div>

          <div className="rounded-2xl border border-stone-200/80 bg-stone-50/70 p-6">
            <Layers className="h-5 w-5 text-stone-900" />
            <h3 className="mt-4 text-sm font-semibold text-stone-950">
              Floor &amp; Wall Placement
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-stone-600">
              Furniture and desk hardware snap to horizontal surfaces, while
              framed art and posters target vertical walls.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
