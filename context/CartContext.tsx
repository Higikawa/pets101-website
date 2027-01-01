"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import {
  getEffectivePrice,
  getSelectedColorStock,
  productHasColorVariants,
  type Product,
  type ProductColorOption,
} from "@/data/products";

export interface CartItem {
  product: Product;
  quantity: number;
  selectedColor?: ProductColorOption;
}

export function getCartItemKey(productId: string, colorName?: string | null): string {
  const cleanColor = colorName?.trim();
  return cleanColor ? `${productId}::${cleanColor}` : productId;
}

interface CartContextValue {
  items: CartItem[];
  itemCount: number;
  mrpSubtotal: number;
  subtotal: number;
  discountAmount: number;
  discountLabel: string | null;
  total: number;
  hydrated: boolean;
  addToCart: (product: Product, selectedColor?: ProductColorOption) => void;
  removeFromCart: (cartKey: string) => void;
  updateQuantity: (cartKey: string, quantity: number) => void;
  clearCart: () => void;
}

const CartContext = createContext<CartContextValue | null>(null);

const STORAGE_KEY = "pnh_wellness_cart_v1";

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let active = true;

    queueMicrotask(() => {
      if (!active) return;
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            setItems(parsed);
          }
        }
      } catch {
        // Ignore storage errors in private browsing modes
      } finally {
        if (active) {
          setHydrated(true);
        }
      }
    });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // Ignore storage quota errors
    }
  }, [items, hydrated]);

  const addToCart = (product: Product, selectedColor?: ProductColorOption) => {
    const normalizedColor = selectedColor?.name?.trim()
      ? {
          name: selectedColor.name.trim(),
          hex: selectedColor.hex.trim() || "#2F4A3C",
        }
      : undefined;
    const hasVariants = productHasColorVariants(product);
    if (hasVariants && !normalizedColor) {
      return;
    }
    const maxAllowed = getSelectedColorStock(product, normalizedColor?.name);
    if (maxAllowed <= 0) {
      return;
    }

    const targetKey = getCartItemKey(product.id, normalizedColor?.name);

    setItems((prev) => {
      const existing = prev.find(
        (entry) =>
          getCartItemKey(entry.product.id, entry.selectedColor?.name) ===
          targetKey
      );
      if (existing) {
        const nextQty = Math.min(maxAllowed, existing.quantity + 1);
        if (nextQty === existing.quantity) {
          return prev;
        }
        return prev.map((entry) =>
          getCartItemKey(entry.product.id, entry.selectedColor?.name) ===
          targetKey
            ? { ...entry, product, quantity: nextQty }
            : entry
        );
      }
      return [
        ...prev,
        {
          product,
          quantity: 1,
          ...(normalizedColor ? { selectedColor: normalizedColor } : {}),
        },
      ];
    });
  };

  const removeFromCart = (cartKey: string) => {
    setItems((prev) =>
      prev.filter(
        (entry) =>
          getCartItemKey(entry.product.id, entry.selectedColor?.name) !== cartKey
      )
    );
  };

  const updateQuantity = (cartKey: string, quantity: number) => {
    if (quantity <= 0) {
      removeFromCart(cartKey);
      return;
    }
    setItems((prev) =>
      prev.map((entry) => {
        if (
          getCartItemKey(entry.product.id, entry.selectedColor?.name) !==
          cartKey
        ) {
          return entry;
        }
        const maxAllowed = getSelectedColorStock(
          entry.product,
          entry.selectedColor?.name
        );
        const clamped =
          maxAllowed > 0 ? Math.min(maxAllowed, quantity) : quantity;
        return { ...entry, quantity: clamped };
      })
    );
  };

  const clearCart = () => {
    setItems([]);
  };

  const itemCount = items.reduce((sum, entry) => sum + entry.quantity, 0);
  const mrpSubtotal = items.reduce(
    (sum, entry) => sum + Number(entry.product.price) * entry.quantity,
    0
  );
  const subtotal = items.reduce(
    (sum, entry) =>
      sum +
      getEffectivePrice(entry.product.price, entry.product.discountPercent) *
        entry.quantity,
    0
  );

  const discountAmount = Math.max(0, mrpSubtotal - subtotal);
  const discountLabel = discountAmount > 0 ? "Product Discounts" : null;
  const total = subtotal;

  return (
    <CartContext.Provider
      value={{
        items,
        itemCount,
        mrpSubtotal,
        subtotal,
        discountAmount,
        discountLabel,
        total,
        hydrated,
        addToCart,
        removeFromCart,
        updateQuantity,
        clearCart,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error("useCart must be used within a CartProvider");
  }
  return ctx;
}