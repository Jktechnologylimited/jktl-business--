"use client";
import { createContext, useContext, type ReactNode } from "react";
import { DEFAULT_PRODUCT_CAPABILITIES, type ProductCapabilities } from "@/lib/product-capability-model";
const Capabilities = createContext<ProductCapabilities>(DEFAULT_PRODUCT_CAPABILITIES);
/** Visibility reflects server-approved booleans; server operations enforce them again. */
export function ProductCapabilitiesProvider({ value, children }: { value: ProductCapabilities; children: ReactNode }) {
  return <Capabilities.Provider value={value}>{children}</Capabilities.Provider>;
}
export function useProductCapabilities() { return useContext(Capabilities); }
