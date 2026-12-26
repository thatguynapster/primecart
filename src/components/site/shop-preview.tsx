/**
 * /sell-online's picture: a shop as a buyer sees it, and the order it brings
 * in. Drawn, like the home page's dashboard. Sample data, not a real shop.
 */
const PRODUCTS = [
  { name: "Linen two-piece", price: "GHS 320", tone: "bg-[#E7DDD0]" },
  { name: "Satin slip dress", price: "GHS 260", tone: "bg-[#D9CFE3]" },
  { name: "Beaded handbag", price: "GHS 180", tone: "bg-[#CFDDD3]" },
  { name: "Block-heel mules", price: "GHS 240", tone: "bg-[#E6D3D0]" },
];

export function ShopPreview() {
  return (
    <div
      aria-hidden="true"
      className="relative w-full overflow-hidden rounded-t-2xl border border-neutral-200/90 bg-white shadow-[0_1px_2px_rgb(0_0_0/0.04),0_24px_60px_-24px_rgb(0_0_0/0.22)] sm:rounded-t-3xl"
    >
      <div className="flex items-center gap-3 border-b border-neutral-200/80 px-4 py-3 sm:px-5">
        <div className="flex gap-1.5">
          <span className="size-2.5 rounded-full bg-neutral-200" />
          <span className="size-2.5 rounded-full bg-neutral-200" />
          <span className="size-2.5 rounded-full bg-neutral-200" />
        </div>
        <div className="ml-1 rounded-md bg-neutral-100 px-2.5 py-1 font-mono text-[11px] text-neutral-500">
          esi.primecart.app
        </div>
      </div>

      <div className="p-4 pb-24 sm:p-6 sm:pb-24">
        <p className="font-display text-base font-bold tracking-tight text-neutral-900">
          Esi’s Closet
        </p>
        <div className="mt-4 grid grid-cols-2 gap-3 text-left sm:grid-cols-4 sm:gap-4">
          {PRODUCTS.map((product) => (
            <div key={product.name}>
              <div className={`aspect-square rounded-xl ${product.tone}`} />
              <p className="mt-2 truncate text-[13px] font-medium text-neutral-800">{product.name}</p>
              <p className="text-[12px] text-neutral-500">{product.price}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="absolute right-3 bottom-3 flex items-center gap-3 rounded-xl border border-neutral-200 bg-white/95 px-3.5 py-2.5 shadow-[0_8px_30px_-8px_rgb(0_0_0/0.25)] sm:right-6 sm:bottom-6">
        <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-neutral-900 text-[11px] font-bold text-white">
          ₵
        </span>
        <div className="leading-tight">
          <p className="text-[12px] font-semibold text-neutral-900">New order · GHS 260</p>
          <p className="mt-0.5 text-[11px] text-neutral-500">Satin slip dress · from Instagram</p>
        </div>
      </div>
    </div>
  );
}
