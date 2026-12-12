'use client';

import React from 'react';
import Image from 'next/image';
import { Camera } from 'lucide-react';
import { Product } from '@/types/product';
import { formatPrice } from '@/lib/format';

interface ProductCardProps {
  product: Product;
  onViewInSpace: (product: Product) => void;
}

export function ProductCard({ product, onViewInSpace }: ProductCardProps) {
  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-stone-200/90 bg-white transition duration-300 hover:-translate-y-0.5 hover:border-stone-300 hover:shadow-lg">
      {/* Product Image */}
      <div className="relative aspect-[4/3] overflow-hidden bg-stone-100">
        <Image
          src={product.image}
          alt={product.name}
          fill
          sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
          className="object-cover transition duration-500 group-hover:scale-[1.03]"
        />
        <span className="absolute left-3 top-3 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-medium text-stone-700 backdrop-blur-xs">
          {product.category}
        </span>
      </div>

      {/* Product Details */}
      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-base font-semibold tracking-tight text-stone-950">
            {product.name}
          </h3>
          <span className="shrink-0 text-base font-semibold text-stone-900">
            {formatPrice(product.price)}
          </span>
        </div>

        <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-stone-500">
          {product.description}
        </p>

        <div className="mt-3 flex items-center justify-between text-[11px] text-stone-500">
          <span>
            {product.width.toFixed(2)}m × {product.height.toFixed(2)}m ×{' '}
            {product.depth.toFixed(2)}m
          </span>
          <span className="capitalize">
            {product.placementType === 'vertical' ? 'Wall mount' : 'Floor / Surface'}
          </span>
        </div>

        {/* Direct AR Action */}
        <button
          type="button"
          onClick={() => onViewInSpace(product)}
          className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-stone-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-stone-800 active:scale-[0.99]"
        >
          <Camera className="h-4 w-4" />
          View in Your Space
        </button>
      </div>
    </article>
  );
}
