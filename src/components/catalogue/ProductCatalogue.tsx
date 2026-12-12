'use client';

import React, { useMemo, useState } from 'react';
import { PRODUCT_CATEGORIES, PRODUCTS } from '@/data/products';
import { Product, ProductCategory } from '@/types/product';
import { ProductCard } from '@/components/catalogue/ProductCard';

interface ProductCatalogueProps {
  searchQuery: string;
  onSelectProductForAR: (product: Product) => void;
}

export function ProductCatalogue({
  searchQuery,
  onSelectProductForAR,
}: ProductCatalogueProps) {
  const [selectedCategory, setSelectedCategory] = useState<'All' | ProductCategory>('All');

  const filteredProducts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return PRODUCTS.filter((product) => {
      const matchesCategory =
        selectedCategory === 'All' || product.category === selectedCategory;
      const matchesQuery =
        !query ||
        product.name.toLowerCase().includes(query) ||
        product.category.toLowerCase().includes(query) ||
        product.description.toLowerCase().includes(query);
      return matchesCategory && matchesQuery;
    });
  }, [selectedCategory, searchQuery]);

  return (
    <section id="products" className="mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
      <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-stone-500">
            AR Catalogue
          </p>
          <h2 className="mt-1.5 text-2xl font-semibold tracking-tight text-stone-950 sm:text-3xl">
            Place Products Directly in Your Room
          </h2>
        </div>

        {/* Category Filters */}
        <div
          className="flex flex-wrap items-center gap-2"
          role="tablist"
          aria-label="Product categories"
        >
          {PRODUCT_CATEGORIES.map((category) => {
            const isActive = selectedCategory === category;
            return (
              <button
                key={category}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setSelectedCategory(category)}
                className={`rounded-full px-4 py-2 text-sm font-medium transition ${
                  isActive
                    ? 'bg-stone-900 text-white shadow-xs'
                    : 'border border-stone-200 bg-white text-stone-700 hover:border-stone-300 hover:bg-stone-100'
                }`}
              >
                {category}
              </button>
            );
          })}
        </div>
      </div>

      {/* Product Grid */}
      {filteredProducts.length > 0 ? (
        <div className="mt-10 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {filteredProducts.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              onViewInSpace={onSelectProductForAR}
            />
          ))}
        </div>
      ) : (
        <div className="mt-10 rounded-2xl border border-dashed border-stone-300 bg-white p-12 text-center">
          <p className="text-sm font-medium text-stone-900">
            No products match &ldquo;{searchQuery}&rdquo;
          </p>
          <p className="mt-1 text-xs text-stone-500">
            Try clearing your search or switching back to All categories.
          </p>
        </div>
      )}
    </section>
  );
}
