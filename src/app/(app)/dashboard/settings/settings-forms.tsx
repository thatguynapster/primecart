"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import { useFormStatus } from "react-dom";

import { Field, FormError, inputClass } from "@/components/dashboard/fields";
import { ImagePicker } from "@/components/dashboard/image-picker";
import { GhanaPhoneInput } from "@/components/phone-input";
import { MAX_PAYMENT_DETAILS } from "@/lib/merchant/payment-details";
import { MAX_RETURNS_POLICY } from "@/lib/merchant/returns-policy";
import type { PaystackBank, PaystackSubaccountDetails } from "@/lib/paystack";
import {
  disableStorefrontPayments,
  enableStorefrontPayments,
  removeBannerImage,
  removeHeroImage,
  removeLogo,
  updateBanner,
  updateHero,
  updatePaymentDetails,
  updatePayoutDetails,
  updateReturnsPolicy,
  updateShopDetails,
  updateSocials,
  uploadBannerImage,
  uploadHeroImage,
  uploadLogo,
  type SettingsState,
} from "./actions";

function Saving({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-md border border-nk-accent bg-transparent px-5 py-2.5 text-sm font-medium text-nk-accent transition-colors hover:bg-nk-accent/12 disabled:cursor-not-allowed disabled:opacity-45"
    >
      {pending ? "Saving…" : label}
    </button>
  );
}

function Saved({ at }: { at?: number }) {
  if (!at) return null;
  return <span className="text-sm text-nk-neutral-500">Saved.</span>;
}

// ---------------------------------------------------------------------------

export function ShopDetailsForm({
  businessName,
  description,
  primaryColor,
  shopUrl,
}: {
  businessName: string;
  description: string | null;
  primaryColor: string;
  shopUrl: string;
}) {
  const [state, formAction] = useActionState<SettingsState, FormData>(
    updateShopDetails,
    {}
  );
  const ids = { name: useId(), description: useId(), colour: useId() };
  const fieldErrors = state.fieldErrors ?? {};

  return (
    <form
      action={formAction}
      className="space-y-5 rounded-md border border-nk-neutral-800 bg-nk-surface p-6 sm:p-8"
    >
      <h2 className="text-base font-medium tracking-tight">
        Shop details
      </h2>

      <FormError message={state.error} />

      <Field
        label="Shop name"
        htmlFor={ids.name}
        error={fieldErrors.businessName}
      >
        <input
          id={ids.name}
          name="businessName"
          defaultValue={businessName}
          className={inputClass}
        />
      </Field>

      <Field
        label="What you sell"
        htmlFor={ids.description}
        hint="Shown on your shop"
      >
        <textarea
          id={ids.description}
          name="description"
          rows={3}
          defaultValue={description ?? ""}
          className={inputClass}
        />
      </Field>

      <Field
        label="Shop colour"
        htmlFor={ids.colour}
        error={fieldErrors.primaryColor}
      >
        <div className="flex items-center gap-3">
          <input
            id={ids.colour}
            name="primaryColor"
            type="color"
            defaultValue={primaryColor}
            className="h-11 w-16 cursor-pointer rounded-sm border border-nk-neutral-800 bg-transparent p-1"
          />
          <p className="text-sm text-nk-neutral-500">
            Used for buttons and the cart badge on your shop.
          </p>
        </div>
      </Field>

      {/* The address is permanent — customers may already have the link. */}
      <div>
        <p className="text-sm font-medium text-nk-text">Shop address</p>
        <p className="mt-2 rounded-md border border-nk-neutral-800 bg-nk-neutral-900 px-4 py-2.5 font-mono text-sm text-nk-neutral-500">
          {shopUrl}
        </p>
        <p className="mt-1.5 text-sm text-nk-neutral-500">
          This cannot be changed — customers may already have the link.
        </p>
      </div>

      <div className="flex items-center gap-4">
        <Saving label="Save changes" />
        <Saved at={state.savedAt} />
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------

export function LogoForm({
  logoUrl,
  businessName,
  configured,
}: {
  logoUrl: string | null;
  businessName: string;
  configured: boolean;
}) {
  const [state, formAction] = useActionState<SettingsState, FormData>(
    uploadLogo,
    {}
  );
  const [removing, setRemoving] = useState(false);

  return (
    <section className="rounded-md border border-nk-neutral-800 bg-nk-surface p-6 sm:p-8">
      <h2 className="text-base font-medium tracking-tight">Logo</h2>
      <p className="mt-2 text-sm leading-relaxed text-nk-neutral-400">
        Shown at the top of your shop. A square image works best. Without one,
        your shop shows the first letter of its name.
      </p>

      {!configured ? (
        <p className="mt-5 rounded-md border border-dashed border-nk-neutral-800 p-5 text-sm text-nk-neutral-500">
          Image storage is not connected yet.
        </p>
      ) : (
        <form
          // Remounting after a save clears the picked file and its preview.
          key={state.savedAt ?? 0}
          action={formAction}
          onReset={(event) => event.preventDefault()}
          className="mt-5 space-y-4"
        >
          <FormError message={state.error} />

          <ImagePicker name="logo" currentUrl={logoUrl} shape="square" />
          {!logoUrl && (
            <p className="text-sm text-nk-neutral-500">
              Without one, your shop shows &ldquo;{businessName.charAt(0).toUpperCase()}&rdquo; instead.
            </p>
          )}

          <div className="flex items-center gap-4">
            <Saving label="Upload" />
            <Saved at={state.savedAt} />
            {logoUrl && (
              <button
                type="button"
                disabled={removing}
                onClick={async () => {
                  setRemoving(true);
                  try {
                    await removeLogo();
                  } finally {
                    setRemoving(false);
                  }
                }}
                className="text-sm text-nk-neutral-500 underline underline-offset-4 hover:text-nk-text disabled:opacity-50"
              >
                {removing ? "Removing…" : "Remove logo"}
              </button>
            )}
          </div>
        </form>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------

/**
 * Shared shape behind the hero and mid-page banner sections (Phase 14) — same
 * three fields (headline, subheading, image), same upload/remove mechanics as
 * LogoForm above, just parameterised so the two sections aren't a duplicated
 * ~90 lines apiece.
 */
function HeroBannerForm({
  title,
  fieldHint,
  imageHint,
  headline,
  subheading,
  imageUrl,
  configured,
  textAction,
  uploadAction,
  onRemoveImage,
}: {
  title: string;
  fieldHint: string;
  imageHint: string;
  headline: string | null;
  subheading: string | null;
  imageUrl: string | null;
  configured: boolean;
  textAction: (prev: SettingsState, formData: FormData) => Promise<SettingsState>;
  uploadAction: (prev: SettingsState, formData: FormData) => Promise<SettingsState>;
  onRemoveImage: () => Promise<void>;
}) {
  const [textState, textFormAction] = useActionState<SettingsState, FormData>(
    textAction,
    {}
  );
  const [imageState, imageFormAction] = useActionState<SettingsState, FormData>(
    uploadAction,
    {}
  );
  const [removing, setRemoving] = useState(false);
  const ids = { headline: useId(), subheading: useId() };

  return (
    <section className="rounded-md border border-nk-neutral-800 bg-nk-surface p-6 sm:p-8">
      <h2 className="text-base font-medium tracking-tight">{title}</h2>
      <p className="mt-2 text-sm leading-relaxed text-nk-neutral-400">
        {fieldHint}
      </p>

      <form action={textFormAction} className="mt-5 space-y-5">
        <FormError message={textState.error} />

        <Field label="Headline" htmlFor={ids.headline} hint="Optional">
          <input
            id={ids.headline}
            name="headline"
            defaultValue={headline ?? ""}
            className={inputClass}
          />
        </Field>

        <Field label="Subheading" htmlFor={ids.subheading} hint="Optional">
          <textarea
            id={ids.subheading}
            name="subheading"
            rows={2}
            defaultValue={subheading ?? ""}
            className={inputClass}
          />
        </Field>

        <div className="flex items-center gap-4">
          <Saving label="Save changes" />
          <Saved at={textState.savedAt} />
        </div>
      </form>

      <div className="mt-6 border-t border-nk-neutral-800 pt-6">
        <p className="text-sm font-medium text-nk-text">Image</p>
        <p className="mt-1 text-sm text-nk-neutral-500">{imageHint}</p>

        {!configured ? (
          <p className="mt-4 rounded-md border border-dashed border-nk-neutral-800 p-5 text-sm text-nk-neutral-500">
            Image storage is not connected yet.
          </p>
        ) : (
          <form
            key={imageState.savedAt ?? 0}
            action={imageFormAction}
            onReset={(event) => event.preventDefault()}
            className="mt-4 space-y-4"
          >
            <FormError message={imageState.error} />

            <ImagePicker name="image" currentUrl={imageUrl} shape="wide" />

            <div className="flex items-center gap-4">
              <Saving label="Upload" />
              <Saved at={imageState.savedAt} />
              {imageUrl && (
                <button
                  type="button"
                  disabled={removing}
                  onClick={async () => {
                    setRemoving(true);
                    try {
                      await onRemoveImage();
                    } finally {
                      setRemoving(false);
                    }
                  }}
                  className="text-sm text-nk-neutral-500 underline underline-offset-4 hover:text-nk-text disabled:opacity-50"
                >
                  {removing ? "Removing…" : "Remove image"}
                </button>
              )}
            </div>
          </form>
        )}
      </div>
    </section>
  );
}

export function HeroForm({
  headline,
  subheading,
  imageUrl,
  configured,
}: {
  headline: string | null;
  subheading: string | null;
  imageUrl: string | null;
  configured: boolean;
}) {
  return (
    <HeroBannerForm
      title="Hero"
      fieldHint="The first thing customers see at the top of your shop. Without a headline, your shop name and description are used instead."
      imageHint="A wide image works best — at least 1920px wide, so it stays sharp across the full width of your shop. Without one, the hero shows as text only."
      headline={headline}
      subheading={subheading}
      imageUrl={imageUrl}
      configured={configured}
      textAction={updateHero}
      uploadAction={uploadHeroImage}
      onRemoveImage={removeHeroImage}
    />
  );
}

export function BannerForm({
  headline,
  subheading,
  imageUrl,
  configured,
}: {
  headline: string | null;
  subheading: string | null;
  imageUrl: string | null;
  configured: boolean;
}) {
  return (
    <HeroBannerForm
      title="Mid-page banner"
      fieldHint="A second banner shown further down your shop. Optional — the section stays hidden until you add a headline or an image, whichever comes first."
      imageHint="A wide image works best — at least 1920px wide, so it stays sharp across the full width of your shop."
      headline={headline}
      subheading={subheading}
      imageUrl={imageUrl}
      configured={configured}
      textAction={updateBanner}
      uploadAction={uploadBannerImage}
      onRemoveImage={removeBannerImage}
    />
  );
}

// ---------------------------------------------------------------------------

/** Bank / MoMo select + account number, shared by payout setup and the checkout switch. */
function PayoutFields({
  banks,
  bankLabel,
  fieldErrors,
}: {
  banks: PaystackBank[];
  bankLabel: string;
  fieldErrors: Record<string, string>;
}) {
  const ids = { bankCode: useId(), accountNumber: useId() };
  const bankOptions = banks.filter((b) => b.type !== "mobile_money");
  const momoOptions = banks.filter((b) => b.type === "mobile_money");

  // A MoMo account number is a phone number, so it gets the phone field.
  const select = useRef<HTMLSelectElement>(null);
  const [bankCode, setBankCode] = useState("");
  const isMomo = momoOptions.some((b) => b.code === bankCode);
  useEffect(() => {
    // React resets the form after the action runs, and the select with it.
    const form = select.current?.form;
    if (!form) return;
    const cleared = () => setBankCode("");
    form.addEventListener("reset", cleared);
    return () => form.removeEventListener("reset", cleared);
  }, []);

  return (
    <>
      <Field label={bankLabel} htmlFor={ids.bankCode} error={fieldErrors.bankCode}>
        <select
          ref={select}
          id={ids.bankCode}
          name="bankCode"
          defaultValue=""
          onChange={(event) => setBankCode(event.currentTarget.value)}
          className={inputClass}
        >
          <option value="" disabled>
            {banks.length === 0 ? "Couldn't load banks — refresh to try again" : "Choose one"}
          </option>
          {momoOptions.length > 0 && (
            <optgroup label="Mobile money">
              {momoOptions.map((bank) => (
                <option key={bank.code} value={bank.code}>
                  {bank.name}
                </option>
              ))}
            </optgroup>
          )}
          {bankOptions.length > 0 && (
            <optgroup label="Banks">
              {bankOptions.map((bank) => (
                <option key={bank.code} value={bank.code}>
                  {bank.name}
                </option>
              ))}
            </optgroup>
          )}
        </select>
      </Field>

      <Field
        label={!bankCode ? "Account or mobile money number" : isMomo ? "Mobile money number" : "Account number"}
        htmlFor={ids.accountNumber}
        error={isMomo ? undefined : fieldErrors.accountNumber}
      >
        {isMomo ? (
          <GhanaPhoneInput
            id={ids.accountNumber}
            name="accountNumber"
            mobile
            required
            requiredMessage="Enter your mobile money number."
            className={`${inputClass} aria-invalid:border-nk-accent-300`}
            error={fieldErrors.accountNumber}
            errorClassName="mt-1.5 text-xs text-nk-accent-300"
          />
        ) : (
          <input
            id={ids.accountNumber}
            name="accountNumber"
            inputMode="numeric"
            placeholder={bankCode ? "Account number" : "0244000000"}
            autoComplete="off"
            className={inputClass}
          />
        )}
      </Field>
    </>
  );
}

/**
 * D-18a/d — "Take payments on your storefront". Off by default. Switching on
 * with a payout account already on file is one click; without one, the
 * payout fields open in the same card and checkout is enabled only once
 * Paystack accepts them. Switching off is immediate. Neither touches
 * existing orders.
 */
export function CheckoutAddonForm({
  enabled,
  hasSubaccount,
  banks,
}: {
  enabled: boolean;
  hasSubaccount: boolean;
  banks: PaystackBank[];
}) {
  const [state, formAction] = useActionState<SettingsState, FormData>(
    enableStorefrontPayments,
    {}
  );
  const [settingUp, setSettingUp] = useState(false);
  const [disabling, setDisabling] = useState(false);
  const [disableError, setDisableError] = useState<string | null>(null);
  const fieldErrors = state.fieldErrors ?? {};
  const needsPayout = !hasSubaccount;

  return (
    <section className="rounded-md border border-nk-neutral-800 bg-nk-surface p-6 sm:p-8">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-base font-medium tracking-tight">
          Take payments on your storefront
        </h2>
        <span
          className={`rounded-sm border px-2 py-0.5 text-xs ${
            enabled
              ? "border-nk-accent-700 text-nk-accent-300"
              : "border-nk-neutral-800 text-nk-neutral-500"
          }`}
        >
          {enabled ? "On" : "Off"}
        </span>
      </div>
      <p className="mt-2 text-sm leading-relaxed text-nk-neutral-400">
        Shoppers pay online by MoMo or card and you&rsquo;re paid the next
        working day. PrimeCart keeps 3% of each payment, delivery
        included, and that covers all payment fees. Stock is held for 24 hours while a shopper pays.
      </p>
      <p className="mt-2 text-sm text-nk-neutral-500">
        For example, on a GHS 200 order the shopper pays GHS 200.00, PrimeCart
        keeps GHS 6.00 and you receive{" "}
        <span className="text-nk-neutral-300">GHS 194.00</span>.
      </p>
      {!enabled && (
        <p className="mt-2 text-sm leading-relaxed text-nk-neutral-500">
          While this is off, shoppers still place orders. You get an email
          with their WhatsApp number to confirm the order and arrange payment,
          and stock is taken when you confirm it.
        </p>
      )}

      {enabled ? (
        <div className="mt-5 flex flex-wrap items-center gap-4">
          <button
            type="button"
            disabled={disabling}
            onClick={async () => {
              setDisabling(true);
              setDisableError(null);
              try {
                const result = await disableStorefrontPayments();
                if (result.error) setDisableError(result.error);
              } catch {
                setDisableError("Could not switch it off. Try again.");
              } finally {
                setDisabling(false);
              }
            }}
            className="rounded-md border border-nk-neutral-800 px-5 py-2.5 text-sm font-medium text-nk-text transition-colors hover:bg-nk-text/7 disabled:opacity-45"
          >
            {disabling ? "Switching off…" : "Switch off"}
          </button>
          <p className="text-sm text-nk-neutral-500">
            Orders already placed aren&rsquo;t affected.
          </p>
          <FormError message={disableError ?? undefined} />
        </div>
      ) : needsPayout && !settingUp ? (
        <div className="mt-5">
          <button
            type="button"
            onClick={() => setSettingUp(true)}
            className="rounded-md border border-nk-accent bg-transparent px-5 py-2.5 text-sm font-medium text-nk-accent transition-colors hover:bg-nk-accent/12"
          >
            Switch on
          </button>
        </div>
      ) : (
        <form action={formAction} className="mt-5 space-y-5">
          <FormError message={state.error} />

          {needsPayout && (
            <>
              <p className="text-sm text-nk-text">
                Where should we send your money?
              </p>
              <PayoutFields
                banks={banks}
                bankLabel="Bank or mobile money"
                fieldErrors={fieldErrors}
              />
            </>
          )}

          <div className="flex items-center gap-4">
            <Saving label={needsPayout ? "Save and switch on" : "Switch on"} />
            {needsPayout && (
              <button
                type="button"
                onClick={() => setSettingUp(false)}
                className="text-sm text-nk-neutral-500 hover:text-nk-text"
              >
                Cancel
              </button>
            )}
          </div>
        </form>
      )}
    </section>
  );
}

/**
 * Payout details — the bank/mobile money account storefront sales settle
 * into. Onboarding is the only other place a subaccount ever gets created;
 * this covers both adding one for the first time (a merchant provisioned
 * without going through onboarding, e.g. seeded directly) and changing an
 * existing one. Current details are shown read-only — Paystack returns the
 * bank as a *name*, not the code `<select>` needs, so "change" always means
 * picking fresh from the dropdown rather than trying to preselect it.
 */
export function PayoutForm({
  banks,
  hasSubaccount,
  current,
}: {
  banks: PaystackBank[];
  /** Whether a subaccount exists at all — drives create-vs-update wording, independent of whether `current` could be fetched. */
  hasSubaccount: boolean;
  /** The fetched display details, or null if there's none yet, or the fetch failed. */
  current: PaystackSubaccountDetails | null;
}) {
  const [state, formAction] = useActionState<SettingsState, FormData>(
    updatePayoutDetails,
    {}
  );
  const fieldErrors = state.fieldErrors ?? {};

  return (
    <section className="rounded-md border border-nk-neutral-800 bg-nk-surface p-6 sm:p-8">
      <h2 className="text-base font-medium tracking-tight">Payout details</h2>
      <p className="mt-2 text-sm leading-relaxed text-nk-neutral-400">
        Where your online storefront payments get paid out. Orders you record
        yourself, and orders paid outside checkout, carry no fee.
      </p>

      {current ? (
        <div className="mt-5 rounded-md border border-nk-neutral-800 bg-nk-neutral-900 px-4 py-3">
          <p className="text-xs text-nk-neutral-500">Currently paid to</p>
          <p className="mt-1 text-sm text-nk-text">
            {current.settlement_bank} · {current.account_number}
          </p>
        </div>
      ) : hasSubaccount ? (
        <p className="mt-5 rounded-md border border-nk-neutral-800 bg-nk-neutral-900 px-4 py-3 text-sm text-nk-neutral-500">
          A payout account is on file — details couldn&rsquo;t be loaded from
          Paystack just now. You can still update it below.
        </p>
      ) : (
        <p className="mt-5 rounded-md border border-dashed border-nk-neutral-800 px-4 py-3 text-sm text-nk-neutral-500">
          No payout account on file yet — storefront sales can&rsquo;t be paid
          out until you add one.
        </p>
      )}

      <form
        key={state.savedAt ?? 0}
        action={formAction}
        className="mt-5 space-y-5"
      >
        <FormError message={state.error} />

        <PayoutFields
          banks={banks}
          bankLabel={hasSubaccount ? "New bank or mobile money" : "Bank or mobile money"}
          fieldErrors={fieldErrors}
        />

        <div className="flex items-center gap-4">
          <Saving label={hasSubaccount ? "Update payout details" : "Add payout details"} />
          <Saved at={state.savedAt} />
        </div>
      </form>
    </section>
  );
}

// ---------------------------------------------------------------------------

/** For orders paid directly to the shop. Empty = invoices don't say how to pay. */
export function PaymentDetailsForm({ details }: { details: string | null }) {
  const [state, formAction] = useActionState<SettingsState, FormData>(
    updatePaymentDetails,
    {}
  );
  const id = useId();

  return (
    // React resets a form after its action; keep what was typed.
    <form
      action={formAction}
      onReset={(event) => event.preventDefault()}
      id="payment-details"
      className="scroll-mt-20 space-y-5 rounded-md border border-nk-neutral-800 bg-nk-surface p-6 sm:p-8"
    >
      <div>
        <h2 className="text-base font-medium tracking-tight">How buyers pay you</h2>
        <p className="mt-2 text-sm leading-relaxed text-nk-neutral-400">
          Your MoMo number or bank account, with the name on it. Buyers see it
          on the invoice for an unpaid order. It isn&rsquo;t shown on orders
          paid online through your shop, or once an order is paid.
        </p>
      </div>

      <FormError message={state.error} />

      <Field label="Payment details" htmlFor={id} hint="Optional">
        <textarea
          id={id}
          name="paymentDetails"
          rows={3}
          maxLength={MAX_PAYMENT_DETAILS}
          defaultValue={details ?? ""}
          placeholder="MTN MoMo 024 400 0000, Ama Mensah"
          className={inputClass}
        />
      </Field>

      <div className="flex items-center gap-4">
        <Saving label="Save payment details" />
        <Saved at={state.savedAt} />
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------

/** The merchant's own policy (D-23). Empty = nothing shown on the shop. */
export function ReturnsPolicyForm({ policy }: { policy: string | null }) {
  const [state, formAction] = useActionState<SettingsState, FormData>(
    updateReturnsPolicy,
    {}
  );
  const id = useId();

  return (
    // React resets a form after its action; keep what was typed.
    <form
      action={formAction}
      onReset={(event) => event.preventDefault()}
      id="returns"
      className="scroll-mt-20 space-y-5 rounded-md border border-nk-neutral-800 bg-nk-surface p-6 sm:p-8"
    >
      <div>
        <h2 className="text-base font-medium tracking-tight">Returns and refunds</h2>
        <p className="mt-2 text-sm leading-relaxed text-nk-neutral-400">
          Your own policy, in your own words. Shoppers can read it at checkout
          and from a link at the bottom of your shop. Say what can be returned,
          how soon, who pays for delivery, and how you refund. You handle
          returns and refunds with shoppers yourself.
        </p>
      </div>

      {/* Electronic Transactions Act 2008, ss.47, 49 and 54. */}
      <div className="rounded-md border border-nk-neutral-800 px-4 py-3 text-xs leading-relaxed text-nk-neutral-400">
        <p className="font-medium text-nk-text">What Ghana&rsquo;s law says</p>
        <ul className="mt-1.5 list-disc space-y-1 pl-4">
          <li>
            Shoppers who buy online can usually cancel within 14 days of
            receiving their goods, whatever your policy says. Food, perishable
            goods and items made to order are among the exceptions.
          </li>
          <li>
            Shoppers must be able to see your business name, address, phone
            and email. If they can&rsquo;t, they can cancel and get a refund.
            Put them in your policy.
          </li>
        </ul>
        <p className="mt-1.5">A short summary, not legal advice.</p>
      </div>

      <FormError message={state.error} />

      <Field label="Your policy" htmlFor={id} hint="Optional">
        <textarea
          id={id}
          name="returnsPolicy"
          rows={7}
          maxLength={MAX_RETURNS_POLICY}
          defaultValue={policy ?? ""}
          className={inputClass}
        />
      </Field>

      <div className="flex items-center gap-4">
        <Saving label="Save policy" />
        <Saved at={state.savedAt} />
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------

/**
 * Footer socials (14.20) — Facebook and Instagram links, plus a WhatsApp
 * number. Each is independently optional; the footer only shows an icon for
 * whichever ones are actually set.
 */
export function SocialsForm({
  facebookUrl,
  instagramUrl,
  whatsappNumber,
}: {
  facebookUrl: string | null;
  instagramUrl: string | null;
  whatsappNumber: string | null;
}) {
  const [state, formAction] = useActionState<SettingsState, FormData>(
    updateSocials,
    {}
  );
  const ids = { facebook: useId(), instagram: useId(), whatsapp: useId() };
  const fieldErrors = state.fieldErrors ?? {};

  return (
    <section
      id="socials"
      className="scroll-mt-20 rounded-md border border-nk-neutral-800 bg-nk-surface p-6 sm:p-8"
    >
      <h2 className="text-base font-medium tracking-tight">Socials</h2>
      <p className="mt-2 text-sm leading-relaxed text-nk-neutral-400">
        Shown as icons in your shop&rsquo;s footer. All optional — only the
        ones you fill in appear.
      </p>

      <form action={formAction} className="mt-5 space-y-5">
        <FormError message={state.error} />

        <Field label="Facebook" htmlFor={ids.facebook} error={fieldErrors.facebookUrl}>
          <input
            id={ids.facebook}
            name="facebookUrl"
            type="url"
            placeholder="https://facebook.com/yourshop"
            defaultValue={facebookUrl ?? ""}
            className={inputClass}
          />
        </Field>

        <Field label="Instagram" htmlFor={ids.instagram} error={fieldErrors.instagramUrl}>
          <input
            id={ids.instagram}
            name="instagramUrl"
            type="url"
            placeholder="https://instagram.com/yourshop"
            defaultValue={instagramUrl ?? ""}
            className={inputClass}
          />
        </Field>

        <Field
          label="WhatsApp number"
          htmlFor={ids.whatsapp}
          hint="Customers can message you directly"
        >
          <GhanaPhoneInput
            id={ids.whatsapp}
            name="whatsappNumber"
            whatsapp
            defaultValue={whatsappNumber}
            className={`${inputClass} aria-invalid:border-nk-accent-300`}
            error={fieldErrors.whatsappNumber}
            errorClassName="mt-1.5 text-xs text-nk-accent-300"
          />
        </Field>

        <div className="flex items-center gap-4">
          <Saving label="Save changes" />
          <Saved at={state.savedAt} />
        </div>
      </form>
    </section>
  );
}
