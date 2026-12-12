'use client';

import React, { useState } from 'react';
import { Box, Menu, Search, ShoppingBag, X } from 'lucide-react';

interface NavbarProps {
  searchQuery: string;
  onSearchChange: (value: string) => void;
}

export function Navbar({ searchQuery, onSearchChange }: NavbarProps) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const toggleSearch = () => {
    if (searchOpen) {
      setSearchOpen(false);
      onSearchChange('');
    } else {
      setSearchOpen(true);
    }
  };

  return (
    <header className="sticky top-0 z-40 border-b border-stone-200/80 bg-stone-50/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        {/* Brand */}
        <a
          href="#home"
          className="flex items-center gap-2.5 text-stone-950 transition hover:opacity-80"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-stone-900 text-white">
            <Box className="h-4.5 w-4.5" />
          </span>
          <span className="text-lg font-semibold tracking-tight">ARSpace</span>
        </a>

        {/* Desktop Nav */}
        <nav className="hidden items-center gap-8 md:flex" aria-label="Primary">
          <a
            href="#home"
            className="text-sm font-medium text-stone-600 transition hover:text-stone-950"
          >
            Home
          </a>
          <a
            href="#products"
            className="text-sm font-medium text-stone-600 transition hover:text-stone-950"
          >
            Products
          </a>
          <a
            href="#about"
            className="text-sm font-medium text-stone-600 transition hover:text-stone-950"
          >
            About
          </a>
        </nav>

        {/* Actions */}
        <div className="flex items-center gap-2">
          {searchOpen && (
            <div className="hidden items-center sm:flex">
              <input
                id="desktop-product-search"
                name="product-search"
                type="search"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Search products…"
                autoFocus
                className="w-48 rounded-full border border-stone-300 bg-white px-3.5 py-1.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-stone-900 focus:outline-none lg:w-56"
              />
            </div>
          )}

          <button
            type="button"
            onClick={toggleSearch}
            aria-label={searchOpen ? 'Close search' : 'Search products'}
            className="flex h-10 w-10 items-center justify-center rounded-full text-stone-700 transition hover:bg-stone-200/60 hover:text-stone-950"
          >
            {searchOpen ? <X className="h-4.5 w-4.5" /> : <Search className="h-4.5 w-4.5" />}
          </button>

          <button
            type="button"
            aria-label="Shopping cart (visual demo)"
            title="Shopping cart (Phase 1 visual icon)"
            className="relative flex h-10 w-10 items-center justify-center rounded-full text-stone-700 transition hover:bg-stone-200/60 hover:text-stone-950"
          >
            <ShoppingBag className="h-4.5 w-4.5" />
            <span className="sr-only">Cart</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label="Toggle menu"
            className="flex h-10 w-10 items-center justify-center rounded-full text-stone-700 transition hover:bg-stone-200/60 md:hidden"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Search + Nav Drawer */}
      {(searchOpen || mobileMenuOpen) && (
        <div className="border-t border-stone-200 bg-white px-4 py-3 sm:px-6 md:hidden">
          {searchOpen && (
            <input
              id="mobile-product-search"
              name="mobile-product-search"
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search products…"
              className="mb-3 w-full rounded-xl border border-stone-300 bg-stone-50 px-3.5 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-stone-900 focus:outline-none sm:hidden"
            />
          )}
          {mobileMenuOpen && (
            <nav className="flex flex-col gap-2" aria-label="Mobile Navigation">
              <a
                href="#home"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg px-2 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100"
              >
                Home
              </a>
              <a
                href="#products"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg px-2 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100"
              >
                Products
              </a>
              <a
                href="#about"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg px-2 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100"
              >
                About
              </a>
            </nav>
          )}
        </div>
      )}
    </header>
  );
}
