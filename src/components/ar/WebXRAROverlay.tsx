'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import {
  AlertTriangle,
  Bug,
  Layers,
  Loader2,
  Move,
  Plus,
  RotateCcw,
  RotateCw,
  Trash2,
  X,
} from 'lucide-react';
import { PRODUCTS } from '@/data/products';
import { Product } from '@/types/product';
import { ARCapabilityReport } from '@/lib/ar-capabilities';
import { formatPrice } from '@/lib/format';
import {
  ARSessionStatusSnapshot,
  InteractionMode,
} from '@/lib/webxr/ar-session-manager';
import { ARDiagnosticPanel } from '@/components/ar/ARDiagnosticPanel';

interface WebXRAROverlayProps {
  overlayRef: React.RefObject<HTMLDivElement | null>;
  activeProduct: Product;
  capabilities: ARCapabilityReport | null;
  status: ARSessionStatusSnapshot;
  interactionMode: InteractionMode;
  errorMessage: string | null;
  onClose: () => void;
  onSelectActiveProduct: (product: Product) => void;
  onChangeInteractionMode: (mode: InteractionMode) => void;
  onResetSelected: () => void;
  onRemoveSelected: () => void;
}

export function WebXRAROverlay({
  overlayRef,
  activeProduct,
  capabilities,
  status,
  interactionMode,
  errorMessage,
  onClose,
  onSelectActiveProduct,
  onChangeInteractionMode,
  onResetSelected,
  onRemoveSelected,
}: WebXRAROverlayProps) {
  const [productPickerOpen, setProductPickerOpen] = useState(false);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);

  const surfaceBadgeStyle =
    status.trackingLost || status.surfaceState === 'vertical-unavailable'
      ? 'bg-amber-500/90 text-stone-950'
      : status.surfaceState === 'detected'
        ? 'bg-emerald-500/90 text-stone-950'
        : 'bg-stone-950/80 text-white';

  return (
    <div
      ref={overlayRef}
      className="fixed inset-0 z-50 flex flex-col justify-between p-4 select-none touch-none"
    >
      {/* Top Bar: Surface Status + Diagnostics + Close */}
      <div className="flex flex-col gap-2.5">
        <div className="flex items-start justify-between gap-2">
          <div
            data-ar-interactive="true"
            className={`inline-flex max-w-[66%] items-center gap-2 rounded-2xl px-3.5 py-2 text-xs font-medium shadow-lg backdrop-blur-md ${surfaceBadgeStyle}`}
          >
            {status.loadingModel ? (
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
            ) : status.trackingLost ||
              status.surfaceState === 'vertical-unavailable' ? (
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  status.surfaceState === 'detected'
                    ? 'bg-stone-950'
                    : 'animate-pulse bg-emerald-400'
                }`}
              />
            )}
            <span className="leading-snug">{status.surfaceMessage}</span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              data-ar-interactive="true"
              onClick={() => setDiagnosticsOpen((prev) => !prev)}
              aria-label="Toggle AR diagnostics"
              className="inline-flex h-10 items-center gap-1 rounded-full bg-stone-950/80 px-3 text-xs font-medium text-white shadow-lg backdrop-blur-md transition active:scale-95"
            >
              <Bug className="h-3.5 w-3.5" />
              Debug
            </button>

            <button
              type="button"
              data-ar-interactive="true"
              onClick={onClose}
              aria-label="Close AR experience"
              className="inline-flex h-10 items-center gap-1.5 rounded-full bg-white/95 px-3.5 text-xs font-semibold text-stone-950 shadow-lg backdrop-blur-md transition active:scale-95"
            >
              <X className="h-4 w-4" />
              Close
            </button>
          </div>
        </div>

        {diagnosticsOpen && (
          <ARDiagnosticPanel
            capabilities={capabilities}
            glbStatus={status.glbLoadStatus}
            sessionState={status.arSessionState}
            initStage={status.initStage}
            webglInfo={status.webglInfo}
            featureProbe={status.featureProbe}
            lastError={errorMessage}
            compact
          />
        )}

        {/* Tracking Lost / Error Alerts */}
        {status.trackingLost && (
          <div
            data-ar-interactive="true"
            className="rounded-xl border border-amber-300/40 bg-amber-950/85 px-3.5 py-2 text-xs text-amber-100 backdrop-blur-md"
          >
            Tracking interrupted. Point your camera at a well-lit textured floor,
            table, or wall and move slowly.
          </div>
        )}

        {errorMessage && (
          <div
            data-ar-interactive="true"
            className="rounded-xl border border-rose-400/40 bg-rose-950/90 px-3.5 py-2 text-xs text-rose-100 backdrop-blur-md"
          >
            {errorMessage}
          </div>
        )}
      </div>

      {/* Bottom Controls: Multi-Product Picker + Gesture Controls */}
      <div className="flex flex-col gap-3">
        {productPickerOpen && (
          <div
            data-ar-interactive="true"
            className="rounded-2xl border border-white/15 bg-stone-950/85 p-3 text-white shadow-xl backdrop-blur-md"
          >
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-300">
                Place Another Product ({status.placedCount} placed)
              </span>
              <button
                type="button"
                onClick={() => setProductPickerOpen(false)}
                className="rounded-full p-1 text-stone-400 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="flex gap-2.5 overflow-x-auto pb-1">
              {PRODUCTS.map((item) => {
                const isActive = item.id === activeProduct.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectActiveProduct(item);
                      setProductPickerOpen(false);
                    }}
                    className={`flex w-24 shrink-0 flex-col items-start rounded-xl border p-1.5 text-left transition ${
                      isActive
                        ? 'border-emerald-400 bg-emerald-500/15'
                        : 'border-white/15 bg-white/5 hover:bg-white/10'
                    }`}
                  >
                    <div className="relative h-14 w-full overflow-hidden rounded-lg bg-stone-800">
                      <Image
                        src={item.image}
                        alt={item.name}
                        fill
                        sizes="96px"
                        className="object-cover"
                      />
                    </div>
                    <span className="mt-1.5 w-full truncate text-[11px] font-medium text-white">
                      {item.name}
                    </span>
                    <span className="text-[10px] text-emerald-300">
                      {formatPrice(item.price)}
                    </span>
                    <span className="text-[10px] capitalize text-stone-400">
                      {item.surfaceTarget}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {status.selectedId && (
          <div
            data-ar-interactive="true"
            className="rounded-2xl border border-white/15 bg-stone-950/85 p-3 text-white shadow-xl backdrop-blur-md"
          >
            <div className="mb-2.5 flex items-center justify-between gap-2 text-xs">
              <div className="min-w-0 flex items-center gap-2">
                <span className="truncate font-semibold text-white">
                  {status.selectedProductName}
                </span>
                {status.selectedProductPrice !== null && (
                  <span className="shrink-0 rounded-full bg-emerald-400/20 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
                    {formatPrice(status.selectedProductPrice)}
                  </span>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {status.placedCount > 1 && (
                  <span className="rounded-full bg-white/15 px-2 py-0.5 text-[11px] font-medium text-white">
                    Total {formatPrice(status.totalPlacedPrice)}
                  </span>
                )}
                <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] text-stone-200">
                  Scale {Math.round(status.selectedScale * 100)}%
                </span>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-2">
              <button
                type="button"
                onClick={() => onChangeInteractionMode('move')}
                className={`inline-flex flex-col items-center justify-center gap-1 rounded-xl py-2 text-[11px] font-medium transition ${
                  interactionMode === 'move'
                    ? 'bg-emerald-400 text-stone-950'
                    : 'bg-white/10 text-white'
                }`}
              >
                <Move className="h-3.5 w-3.5" />
                Move
              </button>

              <button
                type="button"
                onClick={() => onChangeInteractionMode('rotate')}
                className={`inline-flex flex-col items-center justify-center gap-1 rounded-xl py-2 text-[11px] font-medium transition ${
                  interactionMode === 'rotate'
                    ? 'bg-emerald-400 text-stone-950'
                    : 'bg-white/10 text-white'
                }`}
              >
                <RotateCw className="h-3.5 w-3.5" />
                Rotate
              </button>

              <button
                type="button"
                onClick={onResetSelected}
                className="inline-flex flex-col items-center justify-center gap-1 rounded-xl bg-white/10 py-2 text-[11px] font-medium text-white transition active:scale-95"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>

              <button
                type="button"
                onClick={onRemoveSelected}
                className="inline-flex flex-col items-center justify-center gap-1 rounded-xl bg-rose-500/25 py-2 text-[11px] font-medium text-rose-200 transition active:scale-95"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove
              </button>
            </div>
          </div>
        )}

        <div
          data-ar-interactive="true"
          className="flex items-center justify-between gap-3 rounded-2xl border border-white/15 bg-stone-950/85 px-3.5 py-2.5 text-white shadow-xl backdrop-blur-md"
        >
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-white">
              {activeProduct.name} •{' '}
              <span className="text-emerald-300">
                {formatPrice(activeProduct.price)}
              </span>{' '}
              •{' '}
              <span className="font-normal text-stone-300 capitalize">
                {activeProduct.surfaceTarget} placement
              </span>
            </p>
            <p className="truncate text-[11px] text-stone-400">
              {status.placedCount > 0
                ? 'Drag to move/rotate • Pinch to scale • Tap object to select'
                : 'Aim at target surface and tap reticle to place'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setProductPickerOpen((prev) => !prev)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-semibold text-stone-950 transition active:scale-95"
          >
            {status.placedCount > 0 ? (
              <Plus className="h-3.5 w-3.5" />
            ) : (
              <Layers className="h-3.5 w-3.5" />
            )}
            Products
          </button>
        </div>
      </div>
    </div>
  );
}
