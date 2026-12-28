import { Suspense } from "react";
import { connection } from "next/server";
import { getLiveProductsResult } from "@/lib/products";
import StoreClient from "./StoreClient";

async function StoreDataLoader() {
  await connection();
  const { products, categories, error } = await getLiveProductsResult();
  return (
    <StoreClient
      initialProducts={products}
      initialCategories={categories}
      catalogError={error}
    />
  );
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
