"use client";

export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="rounded-xl border border-neutral-300 px-4 py-2 text-[13.5px] font-medium hover:border-neutral-900 print:hidden"
    >
      Print or save as PDF
    </button>
  );
}
