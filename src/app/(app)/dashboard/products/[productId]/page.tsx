import Link from "next/link";
import { notFound } from "next/navigation";

import { TopBar } from "@/components/dashboard/nocturne/top-bar";
import { Card, CardHeading } from "@/components/dashboard/nocturne/ui";
import { ShareLinks } from "@/components/dashboard/share-links";
import { getRootDomain, getStorefrontOrigin } from "@/lib/domain";
import { requireDashboardMerchant } from "@/lib/billing/gate";
import { getProduct, listCategories } from "@/lib/products/queries";
import { variantImages } from "@/lib/products/variants";
import { isImageUploadConfigured } from "@/lib/r2";
import { ProductEditor } from "./product-editor";
import { ProductImages } from "./product-images";

export default async function ProductDetailPage({
  params,
  searchParams,
}: PageProps<"/dashboard/products/[productId]">) {
  const merchant = await requireDashboardMerchant();
  const storefront = merchant.storefront!;
  const { productId } = await params;
  const { from, photos } = await searchParams;

  // Only ever follow a `from` that actually points back into this list — a
  // stray or tampered value falls back to the bare list route rather than
  // sending the merchant somewhere else.
  const backHref =
    typeof from === "string" && from.startsWith("/dashboard/products")
      ? from
      : "/dashboard/products";

  // Scoped by merchantId, so another merchant's id is indistinguishable from a
  // product that does not exist.
  const product = await getProduct(merchant.id, productId);
  if (!product) notFound();

  const categories = await listCategories(merchant.id);

  // Which options have picked each photo — so removing one can say what it
  // will affect before the object is deleted for good.
  const usage: Record<string, string[]> = {};
  for (const variant of product.variants) {
    for (const url of variantImages(variant)) {
      (usage[url] ??= []).push(variant.name);
    }
  }

  return (
    <>
      <TopBar
        title={product.name}
        subtitle={product.category ?? "Product details"}
        shopUrl={getStorefrontOrigin(storefront.subdomain)}
        shopLabel={`${storefront.subdomain}.${getRootDomain()}`}
      />

      <main className="mx-auto w-full max-w-3xl px-5 py-10 sm:px-8 sm:py-14">
      <Link
        href={backHref}
        className="text-sm text-nk-neutral-500 hover:text-nk-text"
      >
        ← Products
      </Link>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-medium tracking-tighter">
          {product.name}
        </h1>
        {!product.isActive && (
          <span className="rounded-full border border-nk-neutral-800 px-2.5 py-1 text-xs font-medium tracking-wide text-nk-neutral-500 uppercase">
            Archived
          </span>
        )}
      </div>

      <div className="mt-8 space-y-8">
        {photos === "failed" && product.images.length === 0 && (
          <p
            role="alert"
            className="rounded-md border border-red-900/60 bg-red-950/40 px-4 py-3 text-sm text-red-300"
          >
            Your product is saved, but its photos couldn&rsquo;t be uploaded.
            Please add them again below.
          </p>
        )}
        {product.isActive && (
          <Card className="p-6">
            <CardHeading>Share this product</CardHeading>
            <p className="mt-1.5 mb-4 text-sm text-nk-neutral-500">
              Use the link made for each place, and orders will show where the
              buyer came from.
            </p>
            <ShareLinks
              url={`${getStorefrontOrigin(storefront.subdomain)}/products/${product.id}`}
              message={`${product.name} from ${storefront.businessName}:`}
            />
          </Card>
        )}
        <ProductImages
          productId={product.id}
          images={product.images}
          usage={usage}
          configured={isImageUploadConfigured()}
        />
        <ProductEditor product={product} categories={categories} />
      </div>
      </main>
    </>
  );
}
