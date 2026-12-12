'use client';

import React, { useEffect, useState } from 'react';
import { Product } from '@/types/product';
import { ARCapabilityReport, detectARCapabilities } from '@/lib/ar-capabilities';
import { ensureModelViewerLoaded } from '@/lib/model-viewer-loader';
import { Navbar } from '@/components/layout/Navbar';
import { HeroSection } from '@/components/home/HeroSection';
import { ProductCatalogue } from '@/components/catalogue/ProductCatalogue';
import { AboutSection } from '@/components/home/AboutSection';
import { Footer } from '@/components/layout/Footer';
import { ARProductLauncher } from '@/components/ar/ARProductLauncher';

export function ARStorefront() {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeARProduct, setActiveARProduct] = useState<Product | null>(null);
  const [capabilities, setCapabilities] = useState<ARCapabilityReport | null>(null);

  useEffect(() => {
    void detectARCapabilities().then((report) => {
      setCapabilities(report);
      if (report.preferredBackend === 'quick-look') {
        void ensureModelViewerLoaded();
      }
    });
  }, []);

  return (
    <div className="min-h-screen bg-stone-50 text-stone-900">
      <Navbar searchQuery={searchQuery} onSearchChange={setSearchQuery} />

      <main>
        <HeroSection />
        <ProductCatalogue
          searchQuery={searchQuery}
          onSelectProductForAR={(product) => setActiveARProduct(product)}
        />
        <AboutSection />
      </main>

      <Footer />

      {activeARProduct && (
        <ARProductLauncher
          product={activeARProduct}
          initialCapabilities={capabilities}
          onClose={() => setActiveARProduct(null)}
        />
      )}
    </div>
  );
}
