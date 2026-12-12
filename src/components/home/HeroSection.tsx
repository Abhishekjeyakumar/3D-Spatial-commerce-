import React from 'react';
import Image from 'next/image';
import { ArrowDownRight, ScanLine } from 'lucide-react';

export function HeroSection() {
  return (
    <section
      id="home"
      className="relative overflow-hidden border-b border-stone-200/80 bg-gradient-to-b from-stone-100/70 to-stone-50"
    >
      <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-12 lg:gap-12 lg:px-8 lg:py-24">
        {/* Copy */}
        <div className="lg:col-span-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-stone-200 bg-white px-3.5 py-1.5 text-xs font-medium text-stone-700 shadow-xs">
            <ScanLine className="h-3.5 w-3.5 text-stone-900" />
            True-to-Scale Mobile Augmented Reality
          </div>

          <h1 className="mt-5 text-4xl font-semibold tracking-tight text-stone-950 sm:text-5xl lg:text-6xl">
            See It. Place It. Experience It.
          </h1>

          <p className="mt-5 max-w-xl text-base leading-relaxed text-stone-600 sm:text-lg">
            Visualize furniture, studio tech, and wall art directly in your room
            before you buy. Tap any product to open your camera and place its
            true-scale 3D model on your floor, desk, or wall.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-4">
            <a
              href="#products"
              className="inline-flex items-center gap-2 rounded-full bg-stone-900 px-6 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-stone-800"
            >
              Explore Products
              <ArrowDownRight className="h-4 w-4" />
            </a>
            <span className="text-xs text-stone-500">
              Works via WebXR, Scene Viewer &amp; Apple Quick Look
            </span>
          </div>
        </div>

        {/* Hero Visual */}
        <div className="lg:col-span-6">
          <div className="relative aspect-[16/10] overflow-hidden rounded-3xl border border-stone-200/90 bg-stone-200 shadow-xl">
            <Image
              src="/images/hero-ar.jpg"
              alt="Smartphone displaying an augmented reality sofa placement inside a modern living room"
              fill
              priority
              sizes="(max-width: 1024px) 100vw, 50vw"
              className="object-cover"
            />
            <div className="pointer-events-none absolute inset-x-4 bottom-4 flex items-center justify-between rounded-2xl border border-white/30 bg-stone-950/65 px-4 py-3 text-white backdrop-blur-md">
              <div>
                <p className="text-xs font-medium text-stone-300">Instant Spatial Placement</p>
                <p className="text-sm font-semibold">1:1 Meter Scale Accuracy</p>
              </div>
              <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-medium">
                GLB &amp; USDZ Ready
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
