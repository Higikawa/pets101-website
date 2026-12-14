import { Suspense } from "react";
import { getLiveProducts } from "@/lib/products";
import StoreClient from "./StoreClient";

async function StoreDataLoader() {
  const products = await getLiveProducts();
  return <StoreClient initialProducts={products} />;
}

export default function StorePage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl px-4 py-16 text-center text-sm text-stone-ink">
          Loading curated shelf...
        </div>
      }
    >
      <StoreDataLoader />
    </Suspense>
  );
}