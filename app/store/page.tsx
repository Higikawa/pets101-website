import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getPaginatedStoreCatalog } from "@/lib/products";
import StoreClient from "./StoreClient";

function getSingleParam(
  params: Record<string, string | string[] | undefined>,
  key: string
): string {
  const val = params[key];
  if (Array.isArray(val)) return val[0] ?? "";
  return typeof val === "string" ? val : "";
}

function buildNormalizedStoreUrl(params: {
  department?: string;
  subcategory?: string;
  q?: string;
  page?: number;
}): string {
  const qs = new URLSearchParams();
  if (params.department) qs.set("department", params.department);
  if (params.subcategory) qs.set("subcategory", params.subcategory);
  if (params.q) qs.set("q", params.q);
  if (params.page && params.page > 1) qs.set("page", String(params.page));
  const encoded = qs.toString();
  return encoded ? `/store?${encoded}` : "/store";
}

async function StoreDataLoader({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const resolved = await searchParamsPromise;

  const departmentSlug =
    getSingleParam(resolved, "department") || getSingleParam(resolved, "dept");
  const subcategorySlug =
    getSingleParam(resolved, "subcategory") || getSingleParam(resolved, "cat");
  const searchQuery = getSingleParam(resolved, "q").trim();
  const rawPage = getSingleParam(resolved, "page");

  const parsedPage = rawPage ? Number(rawPage) : 1;
  const requestedPage =
    Number.isFinite(parsedPage) && parsedPage >= 1
      ? Math.floor(parsedPage)
      : 1;

  const catalog = await getPaginatedStoreCatalog({
    departmentSlug,
    subcategorySlug,
    searchQuery,
    page: requestedPage,
  });

  if (catalog.outOfRange) {
    redirect(
      buildNormalizedStoreUrl({
        department: catalog.selectedDepartmentSlug,
        subcategory: catalog.selectedSubcategorySlug,
        q: searchQuery,
        page: catalog.clampedPage,
      })
    );
  }

  return (
    <StoreClient
      initialProducts={catalog.products}
      departments={catalog.departments}
      categories={catalog.categories}
      totalCount={catalog.totalCount}
      currentPage={catalog.currentPage}
      totalPages={catalog.totalPages}
      pageSize={catalog.pageSize}
      selectedDepartmentSlug={catalog.selectedDepartmentSlug}
      selectedSubcategorySlug={catalog.selectedSubcategorySlug}
      selectedDepartmentName={catalog.selectedDepartmentName}
      selectedSubcategoryName={catalog.selectedSubcategoryName}
      searchQuery={searchQuery}
      catalogError={catalog.error}
    />
  );
}

export default function StorePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-16 text-center text-sm text-stone-ink sm:px-6">
          Loading curated shelf...
        </div>
      }
    >
      <StoreDataLoader searchParamsPromise={searchParams} />
    </Suspense>
  );
}
