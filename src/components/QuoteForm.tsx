import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react"
import {
  PHONE_DISPLAY,
  PHONE_HREF,
  services,
  type ServiceId,
} from "../data/content"
import Button, { Eyebrow } from "./Button"
import { Check } from "./Icons"
import ProformaModal from "./ProformaModal"
import { panel, panelInner, panelWrap, sectionY } from "./layout"

/* ─────────────────────────────────────────────────────────────────────────────
   PRICING ENGINE  (all prices AUD, sourced from Spotless price list)
───────────────────────────────────────────────────────────────────────────── */

type PriceRange = { min: number; max: number }

/** Airbnb / turnover pricing by bedroom count */
const airbnbPrices: Record<string, PriceRange> = {
  Studio: { min: 75, max: 95 },
  "1": { min: 90, max: 120 },
  "2": { min: 120, max: 160 },
  "3": { min: 160, max: 210 },
  "4": { min: 200, max: 270 },
  "5+": { min: 240, max: 320 },
}

/** End-of-lease pricing by beds+baths key */
const leasePrices: Record<string, PriceRange> = {
  "Studio_1": { min: 190, max: 240 },
  "1_1": { min: 240, max: 310 },
  "2_1": { min: 290, max: 360 },
  "2_2": { min: 330, max: 420 },
  "3_1": { min: 360, max: 460 },
  "3_2": { min: 420, max: 520 },
  "3_3": { min: 460, max: 580 },
  "4_1": { min: 480, max: 620 },
  "4_2": { min: 520, max: 680 },
  "4_3": { min: 570, max: 730 },
  "5+_1": { min: 520, max: 720 },
  "5+_2": { min: 580, max: 780 },
  "5+_3": { min: 640, max: 860 },
  "5+_4+": { min: 700, max: 950 },
}

/** Regular house cleaning by bedroom count */
const housePrices: Record<string, PriceRange> = {
  Studio: { min: 65, max: 85 },
  "1": { min: 75, max: 95 },
  "2": { min: 95, max: 135 },
  "3": { min: 130, max: 180 },
  "4": { min: 170, max: 230 },
  "5+": { min: 200, max: 270 },
}

/** Optional additional cleaning services & pricing */
const additionalServicePrices: Record<string, number> = {
  "Carpet steam clean": 80,
  "Steam Cleaning": 80,
  "Oven deep clean": 55,
  "Kitchen exhaust / rangehood": 40,
  "Inside fridge & freezer": 25,
  "Window tracks & screens": 40,
  "Wall spot cleaning": 35,
  "Wall Cleaning": 35,
  "Inside cupboards & cabinets": 35,
  "Balcony / patio clean": 30,
}

const leaseAddonPrices = additionalServicePrices

/** Unit labels for add-on services */
const addonUnits: Record<string, { singular: string; plural: string }> = {
  "Carpet steam clean": { singular: "area", plural: "areas" },
  "Steam Cleaning": { singular: "area", plural: "areas" },
  "Oven deep clean": { singular: "oven", plural: "ovens" },
  "Kitchen exhaust / rangehood": { singular: "unit", plural: "units" },
  "Inside fridge & freezer": { singular: "fridge", plural: "fridges" },
  "Window tracks & screens": { singular: "room", plural: "rooms" },
  "Wall spot cleaning": { singular: "room", plural: "rooms" },
  "Wall Cleaning": { singular: "room", plural: "rooms" },
  "Inside cupboards & cabinets": { singular: "room", plural: "rooms" },
  "Balcony / patio clean": { singular: "balcony", plural: "balconies" },
}

/** Linen-service prices per item type */
const linenItemPrices: Record<string, number> = {
  "Bed linen": 12,
  "Towels": 8,
  "Table linen": 10,
  "Curtains": 20,
  "Cushion & sofa covers": 15,
}

const frequencyDiscount: Record<string, number> = {
  "One-off": 0,
  "Monthly": 0,
  "Fortnightly": 0.05,
  "Weekly": 0.10,
}

function computeEstimate(
  service: ServiceId | null,
  f: FormState,
): PriceRange | null {
  if (!service) return null

  // Calculate add-on total from chosen additional services and their quantities
  const addonTotal = (f.additionalServices ?? []).reduce(
    (acc, extra) => {
      const qty =
        f.addonQuantities?.[extra] && f.addonQuantities[extra] > 0
          ? f.addonQuantities[extra]
          : 1
      return acc + (additionalServicePrices[extra] ?? 0) * qty
    },
    0,
  )

  if (service === "house") {
    const base = housePrices[f.bedrooms] ?? null
    if (!base) return null
    const disc = frequencyDiscount[f.frequency] ?? 0
    return {
      min: Math.round(base.min * (1 - disc)) + addonTotal,
      max: Math.round(base.max * (1 - disc)) + addonTotal,
    }
  }

  if (service === "airbnb") {
    const count = getAirbnbCount(f.listings)
    if (count <= 1 || !f.airbnbListings || f.airbnbListings.length === 0) {
      const base = airbnbPrices[f.bedrooms] ?? null
      if (!base) return null
      return {
        min: base.min + addonTotal,
        max: base.max + addonTotal,
      }
    }

    let minTotal = 0
    let maxTotal = 0
    for (let i = 0; i < count; i++) {
      const listing = f.airbnbListings[i] || {
        propertyType: f.propertyType || "House",
        bedrooms: f.bedrooms || "2",
        bathrooms: f.bathrooms || "1",
      }
      const base = airbnbPrices[listing.bedrooms] ?? airbnbPrices["2"]
      if (base) {
        minTotal += base.min
        maxTotal += base.max
      }
    }

    return {
      min: minTotal + addonTotal,
      max: maxTotal + addonTotal,
    }
  }

  if (service === "lease") {
    const beds = f.bedrooms
    const baths = f.bathrooms
    const key = `${beds}_${baths}`
    const base = leasePrices[key] ?? leasePrices[`${beds}_1`] ?? null
    if (!base) return null
    return {
      min: base.min + addonTotal,
      max: base.max + addonTotal,
    }
  }

  if (service === "linen") {
    if (f.linenItems.length === 0) return null
    const total = f.linenItems.reduce(
      (acc, item) => acc + (linenItemPrices[item] ?? 10),
      0,
    )
    const volumeMultiplier: Record<string, number> = {
      "A single load": 1,
      "A few loads": 2.5,
      "Ongoing service": 4,
    }
    const mult = volumeMultiplier[f.linenVolume] ?? 1
    const base = Math.round(total * mult)
    return {
      min: Math.round(base * 0.9) + addonTotal,
      max: Math.round(base * 1.15) + addonTotal,
    }
  }

  return null
}

export function getAirbnbCount(listings: string): number {
  if (listings === "5+" || listings === "5" || listings === "More than 10") return 5
  if (listings === "4" || listings === "4–10") return 4
  if (listings === "3") return 3
  if (listings === "2" || listings === "2–3") return 2
  const parsed = parseInt(listings, 10)
  return isNaN(parsed) || parsed < 1 ? 1 : Math.min(parsed, 10)
}

export type AirbnbListing = {
  propertyType: string
  bedrooms: string
  bathrooms: string
}

/* ─────────────────────────────────────────────────────────────────────────────
   FORM STATE
───────────────────────────────────────────────────────────────────────────── */

export type FormState = {
  frequency: string
  listings: string
  turnovers: string
  linenSupply: boolean
  linenItems: string[]
  linenVolume: string
  linenCollection: string
  moveOutDate: string
  leaseExtras: string[]
  additionalServices: string[]
  carpetSteamQuantity: number
  addonQuantities: Record<string, number>
  customAdditionalService: string
  propertyType: string
  bedrooms: string
  bathrooms: string
  suburb: string
  name: string
  address: string
  email: string
  phone: string
  contactMethod: string
  notes: string
  preferredDate: string
  airbnbListings: AirbnbListing[]
  airbnbSameDetails: boolean
}

const initial: FormState = {
  frequency: "One-off",
  listings: "1",
  turnovers: "Just once (one-off clean)",
  linenSupply: false,
  linenItems: [],
  linenVolume: "A few loads",
  linenCollection: "Pick-up & delivery",
  moveOutDate: "",
  leaseExtras: [],
  additionalServices: [],
  carpetSteamQuantity: 1,
  addonQuantities: {},
  customAdditionalService: "",
  propertyType: "House",
  bedrooms: "2",
  bathrooms: "1",
  suburb: "",
  name: "",
  address: "",
  email: "",
  phone: "",
  contactMethod: "Phone",
  notes: "",
  preferredDate: "",
  airbnbListings: [
    { propertyType: "House", bedrooms: "2", bathrooms: "1" },
    { propertyType: "Apartment / unit", bedrooms: "1", bathrooms: "1" },
    { propertyType: "House", bedrooms: "3", bathrooms: "2" },
    { propertyType: "House", bedrooms: "2", bathrooms: "1" },
    { propertyType: "House", bedrooms: "2", bathrooms: "1" },
  ],
  airbnbSameDetails: false,
}

type Errors = Partial<Record<"service" | "suburb" | "name" | "address" | "email" | "phone" | "linenItems", string>>

/* ─────────────────────────────────────────────────────────────────────────────
   FIELD PRIMITIVES
───────────────────────────────────────────────────────────────────────────── */

const inputBase =
  "ff-geist block w-full min-h-[52px] rounded-[14px] border border-teal/15 bg-white px-4 text-[16px] text-ink placeholder:text-muted/60 transition-colors hover:border-teal/30 focus:border-turquoise focus:outline-none focus:ring-4 focus:ring-turquoise/20 aria-[invalid=true]:border-[#c2410c]"

function Field({
  label,
  hint,
  error,
  required,
  children,
  htmlFor,
  className = "",
}: {
  label: string
  hint?: string
  error?: string
  required?: boolean
  children: ReactNode
  htmlFor: string
  className?: string
}) {
  return (
    <div className={className}>
      <label
        htmlFor={htmlFor}
        className="ff-geist-medium mb-2 flex items-baseline justify-between gap-3 text-[14px] text-ink"
      >
        <span>
          {label}
          {required && <span className="text-teal-text"> *</span>}
        </span>
        {hint && (
          <span className="ff-geist text-[13px] text-muted">{hint}</span>
        )}
      </label>
      {children}
      {error && (
        <p
          id={`${htmlFor}-error`}
          className="ff-geist mt-2 text-[13px] text-[#b4400b]"
        >
          {error}
        </p>
      )}
    </div>
  )
}

function Segmented({
  legend,
  name,
  options,
  value,
  onChange,
}: {
  legend: string
  name: string
  options: string[]
  value: string
  onChange: (v: string) => void
}) {
  return (
    <fieldset>
      <legend className="ff-geist-medium mb-2 text-[14px] text-ink">
        {legend}
      </legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <label key={o} className="relative cursor-pointer">
            <input
              type="radio"
              name={name}
              value={o}
              checked={value === o}
              onChange={() => onChange(o)}
              className="peer sr-only"
            />
            <span className="ff-geist-medium flex min-h-[44px] items-center rounded-full border border-teal/15 px-4 text-[15px] text-ink transition-colors hover:border-teal/35 peer-checked:border-teal peer-checked:bg-teal peer-checked:text-white peer-focus-visible:ring-4 peer-focus-visible:ring-turquoise/30">
              {o}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

function CheckChips({
  legend,
  options,
  values,
  onToggle,
  error,
  id,
}: {
  legend: string
  options: string[]
  values: string[]
  onToggle: (v: string) => void
  error?: string
  id: string
}) {
  return (
    <fieldset aria-describedby={error ? `${id}-error` : undefined}>
      <legend className="ff-geist-medium mb-2 text-[14px] text-ink">
        {legend}
      </legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => {
          const on = values.includes(o)
          return (
            <label key={o} className="relative cursor-pointer">
              <input
                type="checkbox"
                checked={on}
                onChange={() => onToggle(o)}
                className="peer sr-only"
              />
              <span className="ff-geist-medium flex min-h-[44px] items-center gap-2 rounded-full border border-teal/15 px-4 text-[15px] text-ink transition-colors hover:border-teal/35 peer-checked:border-turquoise peer-checked:bg-turquoise/15 peer-focus-visible:ring-4 peer-focus-visible:ring-turquoise/30">
                <span
                  aria-hidden
                  className={`flex size-[18px] items-center justify-center rounded-[6px] border ${
                    on ? "border-teal bg-teal text-white" : "border-teal/25"
                  }`}
                >
                  {on && <Check size={14} />}
                </span>
                {o}
              </span>
            </label>
          )
        })}
      </div>
      {error && (
        <p
          id={`${id}-error`}
          className="ff-geist mt-2 text-[13px] text-[#b4400b]"
        >
          {error}
        </p>
      )}
    </fieldset>
  )
}

function Select({
  id,
  value,
  onChange,
  options,
}: {
  id: string
  value: string
  onChange: (v: string) => void
  options: string[]
}) {
  return (
    <div className="relative">
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`${inputBase} appearance-none pr-10`}
      >
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
      <svg
        aria-hidden
        width="16"
        height="16"
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-teal"
      >
        <path d="m5 7.5 5 5 5-5" />
      </svg>
    </div>
  )
}

function GroupHeading({ index, title }: { index: string; title: string }) {
  return (
    <div className="mb-6 flex items-center gap-4">
      <span className="ff-geist-medium flex size-9 shrink-0 items-center justify-center rounded-full bg-sand text-[14px] text-teal">
        {index}
      </span>
      <h3 className="ff-geist-medium text-[20px] leading-tight text-ink">
        {title}
      </h3>
      <span aria-hidden className="h-px flex-1 bg-teal/10" />
    </div>
  )
}

/* ─────────────────────────────────────────────────────────────────────────────
   ESTIMATE PANEL
───────────────────────────────────────────────────────────────────────────── */

function EstimatePanel({
  estimate,
  service,
  frequency,
  onOpenProforma,
}: {
  estimate: PriceRange | null
  service: ServiceId | null
  frequency: string
  onOpenProforma?: () => void
}) {
  if (!service) return null

  const hasEstimate = estimate !== null
  const discountLabel: Record<string, string> = {
    Weekly: "10% weekly discount applied",
    Fortnightly: "5% fortnightly discount applied",
  }
  const showDiscount = service === "house" && discountLabel[frequency]

  return (
    <div
      className="mt-6 overflow-hidden rounded-[18px] sm:rounded-[20px] border border-turquoise/20 bg-gradient-to-br from-teal/[0.06] to-turquoise/[0.04] p-4 sm:p-6 transition-all duration-300"
      role="region"
      aria-label="Price estimate"
      aria-live="polite"
    >
      <div className="flex items-start justify-between gap-3 sm:gap-4">
        <div>
          <p className="ff-geist-medium text-[12px] sm:text-[13px] uppercase tracking-wider text-teal/70">
            Estimated price
          </p>
          {hasEstimate ? (
            <p className="ff-geist mt-1 text-[clamp(24px,3vw,36px)] font-bold leading-none text-teal">
              ${estimate!.min}
              <span className="text-[0.65em] text-teal/60"> – ${estimate!.max}</span>
              <span className="ff-geist ml-1.5 sm:ml-2 text-[13px] sm:text-[14px] font-normal text-muted">
                AUD
              </span>
            </p>
          ) : (
            <p className="ff-geist mt-1 text-[16px] sm:text-[18px] italic text-muted">
              Fill in details above to see your estimate
            </p>
          )}
          {showDiscount && hasEstimate && (
            <p className="ff-geist mt-2 flex items-center gap-1.5 text-[12px] sm:text-[13px] text-teal">
              <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-teal text-white">
                <Check size={10} />
              </span>
              {discountLabel[frequency]}
            </p>
          )}
        </div>
        <div className="shrink-0 rounded-[12px] bg-turquoise-bright/10 p-2 sm:p-2.5">
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            className="text-teal sm:h-[22px] sm:w-[22px]"
          >
            <circle cx="12" cy="12" r="10" />
            <path d="M12 8v4m0 4h.01" />
          </svg>
        </div>
      </div>

      <p className="ff-geist mt-3 sm:mt-4 text-[11px] sm:text-[12px] leading-[1.5] text-muted">
        * Prices are estimates only and may vary depending on property size,
        condition, and additional requirements. A final quote will be confirmed
        after review.
      </p>

      {hasEstimate && (
        <div className="mt-4 grid grid-cols-3 gap-1.5 sm:gap-2 border-t border-teal/10 pt-3 sm:pt-4 text-center">
          {[
            { icon: "✓", label: "No obligation" },
            { icon: "⟳", label: "Free revision" },
            { icon: "★", label: "Satisfaction guarantee" },
          ].map(({ icon, label }) => (
            <div key={label} className="rounded-[10px] bg-white/70 px-1 py-1.5 sm:py-2">
              <span className="block text-[14px] sm:text-[16px]">{icon}</span>
              <span className="ff-geist mt-0.5 block text-[10px] sm:text-[11px] leading-tight text-muted">
                {label}
              </span>
            </div>
          ))}
        </div>
      )}

      {hasEstimate && onOpenProforma && (
        <div className="mt-4 pt-3.5 border-t border-teal/10 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <p className="ff-geist text-[12px] text-muted">
            Want an itemized calculation with full scope of work?
          </p>
          <button
            type="button"
            onClick={onOpenProforma}
            className="ff-geist-medium inline-flex items-center justify-center gap-1.5 rounded-full border border-teal/20 bg-white/90 px-3.5 py-1.5 text-[12px] text-teal shadow-2xs transition-all hover:border-teal/40 hover:bg-white hover:-translate-y-0.5 active:translate-y-0"
          >
            <svg
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
              <line x1="16" y1="13" x2="8" y2="13" />
              <line x1="16" y1="17" x2="8" y2="17" />
            </svg>
            <span>Download Estimate Sheet (PNG / PDF)</span>
          </button>
        </div>
      )}
    </div>
  )
}

/* ─────────────────────────────────────────────────────────────────────────────
   BOOKING STEP
───────────────────────────────────────────────────────────────────────────── */

function BookingStep({
  f,
  set,
  errors,
  fid,
  estimate,
  service,
  status,
  onBack,
  onOpenProforma,
}: {
  f: FormState
  set: <K extends keyof FormState>(k: K, v: FormState[K]) => void
  errors: Errors
  fid: (n: string) => string
  estimate: PriceRange | null
  service: ServiceId | null
  status: "idle" | "sending" | "sent"
  onBack: () => void
  onOpenProforma?: () => void
}) {
  const selected = services.find((s) => s.id === service)
  return (
    <div className="space-y-8">
      {/* Estimate summary card */}
      {estimate && (
        <div className="rounded-[18px] sm:rounded-[20px] bg-teal p-4 sm:p-6 text-white">
          <p className="ff-geist text-[12px] sm:text-[13px] text-white/65">Your quote for</p>
          <p className="ff-geist-semibold mt-0.5 text-[16px] sm:text-[18px]">
            {selected?.name}
          </p>
          {service === "airbnb" && getAirbnbCount(f.listings) > 1 ? (
            <div className="mt-2 space-y-1 text-[12px] text-white/90">
              <span className="ff-geist-medium text-turquoise-glow">
                Portfolio of {getAirbnbCount(f.listings)} Properties:
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 mt-1">
                {f.airbnbListings.slice(0, getAirbnbCount(f.listings)).map((l, i) => (
                  <div key={i} className="rounded-lg bg-white/10 px-2.5 py-1 text-[11.5px] border border-white/10">
                    <strong>Listing {i + 1}:</strong> {l.bedrooms} Bed · {l.bathrooms} Bath ({l.propertyType})
                  </div>
                ))}
              </div>
              {f.turnovers && (
                <p className="text-[11.5px] text-white/70 pt-0.5">
                  Turnover requirement: {f.turnovers}
                </p>
              )}
            </div>
          ) : (
            <p className="ff-geist text-[12px] sm:text-[13px] text-white/75 mt-0.5">
              {f.propertyType} {service !== "linen" ? `· ${f.bedrooms} Bed · ${f.bathrooms} Bath` : ""}
              {service === "house" && f.frequency ? ` · ${f.frequency}` : ""}
              {service === "airbnb" && f.turnovers ? ` · ${f.turnovers}` : ""}
            </p>
          )}
          <div className="mt-3 sm:mt-4">
            <p className="ff-geist text-[11px] sm:text-[12px] uppercase tracking-wider text-white/60">
              Estimated price
            </p>
            <p className="ff-geist-semibold mt-1 text-[26px] sm:text-[32px] leading-none text-turquoise-bright">
              ${estimate.min}
              <span className="text-[0.6em] text-white/50">
                {" "}– ${estimate.max}
              </span>
              <span className="ff-geist ml-1.5 sm:ml-2 text-[13px] sm:text-[14px] font-normal text-white/50">
                AUD
              </span>
            </p>
            <p className="ff-geist mt-1 text-[11px] sm:text-[12px] text-white/50">
              Prices may vary by property condition
            </p>
            {f.additionalServices.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {f.additionalServices.map((addon) => {
                  const qty = f.addonQuantities?.[addon] || 1
                  const unit = addonUnits[addon] || { singular: "item", plural: "items" }
                  const unitLabel = qty === 1 ? unit.singular : unit.plural
                  const label =
                    qty > 1 ? `${addon} (${qty} ${unitLabel})` : addon
                  return (
                    <span
                      key={addon}
                      className="ff-geist rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-medium text-turquoise-glow"
                    >
                      + {label}
                    </span>
                  )
                })}
                {f.customAdditionalService.trim() && (
                  <span className="ff-geist rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-medium text-turquoise-glow">
                    + {f.customAdditionalService.trim()}
                  </span>
                )}
              </div>
            )}
          </div>
          <div className="mt-4 flex flex-wrap gap-1.5 sm:gap-2">
            {["No hidden fees", "Free cancellation (24hrs)", "Insured cleaners"].map(
              (t) => (
                <span
                  key={t}
                  className="ff-geist flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 sm:px-3 py-1 text-[11px] sm:text-[12px] text-white/80"
                >
                  <Check size={11} />
                  {t}
                </span>
              ),
            )}
          </div>

          {onOpenProforma && (
            <div className="mt-4 pt-3.5 border-t border-white/15 flex flex-wrap items-center justify-between gap-3">
              <span className="ff-geist text-[11px] sm:text-[12px] text-white/75">
                Review full itemized rates, scope of work &amp; terms:
              </span>
              <button
                type="button"
                onClick={onOpenProforma}
                className="ff-geist-medium inline-flex items-center gap-2 rounded-full bg-white/20 hover:bg-white/30 text-white px-3.5 py-1.5 text-[12px] transition-all hover:scale-[1.02] active:scale-95"
              >
                <svg
                  width="13"
                  height="13"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <polyline points="14 2 14 8 20 8" />
                  <line x1="16" y1="13" x2="8" y2="13" />
                  <line x1="16" y1="17" x2="8" y2="17" />
                </svg>
                <span>Download Estimate Sheet (PNG / PDF)</span>
              </button>
            </div>
          )}
        </div>
      )}

      <GroupHeading index="04" title="Book your clean" />

      <div className="space-y-5 sm:space-y-6">
        <div data-field="name">
          <Field label="Full name" required error={errors.name} htmlFor={fid("name")}>
            <input
              id={fid("name")}
              value={f.name}
              onChange={(e) => set("name", e.target.value)}
              autoComplete="name"
              aria-invalid={!!errors.name}
              aria-describedby={errors.name ? `${fid("name")}-error` : undefined}
              className={inputBase}
            />
          </Field>
        </div>

        <div data-field="address">
          <Field
            label="Full property address"
            required
            error={errors.address}
            htmlFor={fid("address")}
          >
            <input
              id={fid("address")}
              value={f.address}
              onChange={(e) => set("address", e.target.value)}
              autoComplete="street-address"
              placeholder="e.g. 12 Collins St, Melbourne VIC 3000"
              aria-invalid={!!errors.address}
              aria-describedby={errors.address ? `${fid("address")}-error` : undefined}
              className={inputBase}
            />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 sm:gap-5">
          <div data-field="email">
            <Field label="Email" required error={errors.email} htmlFor={fid("email")}>
              <input
                id={fid("email")}
                type="email"
                value={f.email}
                onChange={(e) => set("email", e.target.value)}
                autoComplete="email"
                aria-invalid={!!errors.email}
                aria-describedby={errors.email ? `${fid("email")}-error` : undefined}
                className={inputBase}
              />
            </Field>
          </div>
          <div data-field="phone">
            <Field label="Phone" required error={errors.phone} htmlFor={fid("phone")}>
              <input
                id={fid("phone")}
                type="tel"
                value={f.phone}
                onChange={(e) => set("phone", e.target.value)}
                autoComplete="tel"
                placeholder="04xx xxx xxx"
                aria-invalid={!!errors.phone}
                aria-describedby={errors.phone ? `${fid("phone")}-error` : undefined}
                className={inputBase}
              />
            </Field>
          </div>
        </div>

        <Field
          label="Preferred date"
          hint="Optional – we'll confirm availability"
          htmlFor={fid("preferredDate")}
          className="w-full sm:max-w-[320px]"
        >
          <input
            id={fid("preferredDate")}
            type="date"
            value={f.preferredDate}
            onChange={(e) => set("preferredDate", e.target.value)}
            min={new Date().toISOString().split("T")[0]}
            className={inputBase}
          />
        </Field>

        <div className="sm:col-span-2">
          <Segmented
            legend="Preferred contact method"
            name="contactMethod"
            options={["Phone", "Email"]}
            value={f.contactMethod}
            onChange={(v) => set("contactMethod", v)}
          />
        </div>

        <Field
          label="Anything else we should know?"
          hint="Optional"
          htmlFor={fid("notes")}
        >
          <textarea
            id={fid("notes")}
            rows={3}
            value={f.notes}
            onChange={(e) => set("notes", e.target.value)}
            placeholder="Access details, pets, priority areas, preferred days…"
            className={`${inputBase} py-3`}
          />
        </Field>
      </div>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between border-t border-teal/10 pt-6">
        <button
          type="button"
          onClick={onBack}
          className="ff-geist flex min-h-[44px] items-center justify-center gap-2 text-[14px] text-muted transition-colors hover:text-ink sm:justify-start"
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
          >
            <path d="M12 4L6 10l6 6" />
          </svg>
          Back to estimate
        </button>
        <Button
          as="button"
          type="submit"
          arrow
          disabled={status === "sending"}
          className="w-full sm:w-auto sm:min-w-[220px]"
        >
          {status === "sending" ? "Booking…" : "Confirm Booking Request"}
        </Button>
      </div>
    </div>
  )
}

/* ─────────────────────────────────────────────────────────────────────────────
   MAIN FORM
───────────────────────────────────────────────────────────────────────────── */

export default function QuoteForm({
  service,
  onServiceChange,
}: {
  service: ServiceId | null
  onServiceChange: (id: ServiceId) => void
}) {
  const uid = useId()
  const [f, setF] = useState<FormState>(initial)
  const [errors, setErrors] = useState<Errors>({})
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle")
  const [step, setStep] = useState<"quote" | "booking">("quote")
  const [showProforma, setShowProforma] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)
  const successRef = useRef<HTMLDivElement>(null)

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) =>
    setF((prev) => ({ ...prev, [k]: v }))

  const updateAddonQty = (extra: string, delta: number) => {
    setF((prev) => {
      const current = prev.addonQuantities?.[extra] || 1
      const nextQty = Math.max(1, current + delta)
      return {
        ...prev,
        addonQuantities: {
          ...prev.addonQuantities,
          [extra]: nextQty,
        },
        ...(extra === "Carpet steam clean" || extra === "Steam Cleaning"
          ? { carpetSteamQuantity: nextQty }
          : {}),
      }
    })
  }

  const toggle = (
    k: "linenItems" | "leaseExtras" | "additionalServices",
    v: string,
  ) =>
    setF((prev) => {
      const exists = prev[k].includes(v)
      const nextList = exists
        ? prev[k].filter((x) => x !== v)
        : [...prev[k], v]

      const nextQuantities = { ...prev.addonQuantities }
      if (k === "additionalServices") {
        if (exists) {
          delete nextQuantities[v]
        } else {
          nextQuantities[v] = 1
        }
      }

      return {
        ...prev,
        [k]: nextList,
        addonQuantities: nextQuantities,
        ...(v === "Carpet steam clean" || v === "Steam Cleaning"
          ? { carpetSteamQuantity: 1 }
          : {}),
      }
    })

  const updateAirbnbListing = (index: number, key: keyof AirbnbListing, value: string) => {
    setF((prev) => {
      const currentListings = [...(prev.airbnbListings || [])]
      while (currentListings.length <= index) {
        currentListings.push({
          propertyType: prev.propertyType || "House",
          bedrooms: prev.bedrooms || "2",
          bathrooms: prev.bathrooms || "1",
        })
      }

      if (prev.airbnbSameDetails) {
        const updated = currentListings.map((l) => ({
          ...l,
          [key]: value,
        }))
        return {
          ...prev,
          airbnbListings: updated,
          ...(key === "bedrooms" && index === 0 ? { bedrooms: value } : {}),
          ...(key === "bathrooms" && index === 0 ? { bathrooms: value } : {}),
          ...(key === "propertyType" && index === 0 ? { propertyType: value } : {}),
        }
      }

      currentListings[index] = {
        ...currentListings[index],
        [key]: value,
      }

      return {
        ...prev,
        airbnbListings: currentListings,
        ...(key === "bedrooms" && index === 0 ? { bedrooms: value } : {}),
        ...(key === "bathrooms" && index === 0 ? { bathrooms: value } : {}),
        ...(key === "propertyType" && index === 0 ? { propertyType: value } : {}),
      }
    })
  }

  const toggleAirbnbSameDetails = (same: boolean) => {
    setF((prev) => {
      if (same) {
        const baseListing = prev.airbnbListings?.[0] || {
          propertyType: prev.propertyType || "House",
          bedrooms: prev.bedrooms || "2",
          bathrooms: prev.bathrooms || "1",
        }
        const updated = (prev.airbnbListings || []).map(() => ({
          ...baseListing,
        }))
        return {
          ...prev,
          airbnbSameDetails: true,
          airbnbListings: updated,
        }
      }
      return {
        ...prev,
        airbnbSameDetails: false,
      }
    })
  }

  // When switching service to/from End of Lease, ensure add-on options are sanitized
  useEffect(() => {
    if (service === "lease") {
      setF((prev) => {
        const leaseOptions = ["Steam Cleaning", "Wall Cleaning"]
        const sanitized = prev.additionalServices
          .map((s) => {
            if (s === "Carpet steam clean") return "Steam Cleaning"
            if (s === "Wall spot cleaning") return "Wall Cleaning"
            return s
          })
          .filter((s) => leaseOptions.includes(s))

        const quantities = { ...prev.addonQuantities }
        Object.keys(quantities).forEach((k) => {
          if (!leaseOptions.includes(k)) {
            delete quantities[k]
          }
        })
        if (prev.additionalServices.includes("Carpet steam clean") && !quantities["Steam Cleaning"]) {
          quantities["Steam Cleaning"] = prev.carpetSteamQuantity || 1
        }

        const isUnchanged =
          sanitized.length === prev.additionalServices.length &&
          sanitized.every((v, i) => v === prev.additionalServices[i])

        if (isUnchanged) return prev

        return {
          ...prev,
          additionalServices: sanitized,
          addonQuantities: quantities,
        }
      })
    }
  }, [service])

  useEffect(() => {
    if (status === "sent") successRef.current?.focus()
  }, [status])

  useEffect(() => {
    if (service) setErrors((e) => ({ ...e, service: undefined }))
  }, [service])

  useEffect(() => {
    setStep("quote")
  }, [service])

  const fid = (name: string) => `${uid}-${name}`
  const estimate = computeEstimate(service, f)

  function validateQuoteStep(): Errors {
    const e: Errors = {}
    if (!service) e.service = "Choose the service you would like quoted."
    if (service === "linen" && f.linenItems.length === 0)
      e.linenItems = "Select at least one item type."
    if (!f.suburb.trim()) e.suburb = "Enter your suburb or postcode."
    return e
  }

  function validateBookingStep(): Errors {
    const e: Errors = {}
    if (!f.name.trim()) e.name = "Enter your name."
    if (!f.address.trim()) e.address = "Enter the full property address."
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim()))
      e.email = "Enter a valid email address."
    if (f.phone.replace(/\D/g, "").length < 8)
      e.phone = "Enter a valid phone number."
    return e
  }

  function handleProceedToBooking() {
    const e = validateQuoteStep()
    setErrors(e)
    if (Object.keys(e).length > 0) {
      const firstKey = Object.keys(e)[0]
      const target = formRef.current?.querySelector<HTMLElement>(
        `[data-field="${firstKey}"]`,
      )
      target?.scrollIntoView({ behavior: "smooth", block: "center" })
      return
    }
    setStep("booking")
    // Scroll to the top of the quote section (not the whole page)
    setTimeout(() => {
      document
        .getElementById("quote")
        ?.scrollIntoView({ behavior: "smooth", block: "start" })
    }, 50)
  }

  async function onSubmit(ev: FormEvent) {
    ev.preventDefault()
    if (step === "quote") {
      handleProceedToBooking()
      return
    }
    const e = validateBookingStep()
    setErrors(e)
    if (Object.keys(e).length > 0) {
      const firstKey = Object.keys(e)[0]
      const target = formRef.current?.querySelector<HTMLElement>(
        `[data-field="${firstKey}"]`,
      )
      target?.scrollIntoView({ behavior: "smooth", block: "center" })
      target
        ?.querySelector<HTMLElement>("input, select, textarea")
        ?.focus({ preventScroll: true })
      return
    }
    setStatus("sending")

    const selectedService = services.find((s) => s.id === service)
    const estimateText = estimate
      ? `$${estimate.min} – $${estimate.max} AUD`
      : "Contact for quote"

    const formattedServices = f.additionalServices.map((addon) => {
      const qty = f.addonQuantities?.[addon] || 1
      const unit = addonUnits[addon] || { singular: "item", plural: "items" }
      const unitLabel = qty === 1 ? unit.singular : unit.plural
      return qty > 1 ? `${addon} (${qty} ${unitLabel})` : addon
    })
    const allExtras = [
      ...formattedServices,
      ...f.leaseExtras,
      f.customAdditionalService.trim()
        ? `Custom: ${f.customAdditionalService.trim()}`
        : "",
    ].filter(Boolean)
    const uniqueExtras = Array.from(new Set(allExtras)).join(", ")

    // Shared booking payload
    const airbnbCount = service === "airbnb" ? getAirbnbCount(f.listings) : 1
    const airbnbBreakdown =
      service === "airbnb" && airbnbCount > 1
        ? f.airbnbListings
            .slice(0, airbnbCount)
            .map(
              (l, i) =>
                `Listing ${i + 1}: ${l.propertyType}, ${l.bedrooms} beds, ${l.bathrooms} baths`,
            )
            .join(" | ")
        : ""

    const sheetPayload = {
      service: selectedService?.name ?? service ?? "",
      estimate: estimateText,
      propertyType:
        service === "airbnb" && airbnbCount > 1
          ? `${airbnbCount} Airbnb listings`
          : f.propertyType,
      bedrooms:
        service === "airbnb" && airbnbCount > 1
          ? f.airbnbListings
              .slice(0, airbnbCount)
              .map((l, i) => `L${i + 1}: ${l.bedrooms}`)
              .join(", ")
          : service !== "linen"
            ? f.bedrooms
            : "N/A",
      bathrooms:
        service === "airbnb" && airbnbCount > 1
          ? f.airbnbListings
              .slice(0, airbnbCount)
              .map((l, i) => `L${i + 1}: ${l.bathrooms}`)
              .join(", ")
          : service !== "linen"
            ? f.bathrooms
            : "N/A",
      airbnbListingsBreakdown: airbnbBreakdown,
      suburb: f.suburb,
      address: f.address,
      frequency:
        service === "house"
          ? f.frequency
          : service === "airbnb"
            ? f.turnovers
            : "",
      turnovers: service === "airbnb" ? f.turnovers : "",
      extras: uniqueExtras,
      addonDetails: f.additionalServices.map((addon) => ({
        service: addon,
        quantity: f.addonQuantities?.[addon] || 1,
        total: (additionalServicePrices[addon] ?? 0) * (f.addonQuantities?.[addon] || 1),
      })),
      carpetSteamQuantity: f.additionalServices.includes("Carpet steam clean")
        ? f.addonQuantities?.["Carpet steam clean"] || 1
        : f.additionalServices.includes("Steam Cleaning")
          ? f.addonQuantities?.["Steam Cleaning"] || 1
          : 0,
      linenItems: service === "linen" ? f.linenItems.join(", ") : "",
      moveOutDate: service === "lease" ? f.moveOutDate : "",
      preferredDate: f.preferredDate,
      name: f.name,
      email: f.email,
      phone: f.phone,
      contactMethod: f.contactMethod,
      notes: f.notes,
    }

    // ── Run both submissions in parallel ──────────────────────────────────────
    await Promise.allSettled([

      // 1️⃣  Email notification via Web3Forms (free — https://web3forms.com)
      //     ⚠️  Replace "YOUR_WEB3FORMS_ACCESS_KEY" with your key
      fetch("https://api.web3forms.com/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          access_key: "YOUR_WEB3FORMS_ACCESS_KEY",
          subject: `🧹 New Booking – ${selectedService?.name ?? service} (${f.suburb})`,
          from_name: f.name,
          replyto: f.email,
          message: [
            `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
            `  SPOTLESS – NEW BOOKING REQUEST`,
            `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
            `SERVICE:       ${sheetPayload.service}`,
            `ESTIMATE:      ${estimateText}`,
            ``,
            `PROPERTY:      ${f.propertyType}`,
            `BEDROOMS:      ${sheetPayload.bedrooms}`,
            `BATHROOMS:     ${sheetPayload.bathrooms}`,
            `SUBURB:        ${f.suburb}`,
            `ADDRESS:       ${f.address}`,
            sheetPayload.frequency ? `FREQUENCY:     ${sheetPayload.frequency}` : "",
            sheetPayload.extras    ? `EXTRAS:        ${sheetPayload.extras}` : "",
            sheetPayload.moveOutDate ? `MOVE-OUT DATE: ${sheetPayload.moveOutDate}` : "",
            service === "linen"    ? `LINEN ITEMS:   ${f.linenItems.join(", ")}` : "",
            ``,
            `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
            `NAME:          ${f.name}`,
            `EMAIL:         ${f.email}`,
            `PHONE:         ${f.phone}`,
            `CONTACT VIA:   ${f.contactMethod}`,
            f.preferredDate ? `PREFERRED DATE: ${f.preferredDate}` : "",
            f.notes ? `\nNOTES: ${f.notes}` : "",
          ].filter(Boolean).join("\n"),
        }),
      }).catch((err) => console.error("Web3Forms error:", err)),

      // 2️⃣  Log to Google Sheet via Apps Script
      fetch(
        "https://script.google.com/macros/s/AKfycbwzhCPnRPN_vmiF-YkloDsww5CE2pZKpDpdQrO_Jp7Ub-Ky7dNIqyz8MiXNEmBnnp4b/exec",
        {
          method: "POST",
          mode: "no-cors",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify(sheetPayload),
        }
      ).catch((err) => console.error("Sheets logging error:", err)),

    ])

    // Meta Pixel conversion tracking
    if (typeof window !== "undefined" && typeof window.fbq === "function") {
      window.fbq("track", "Lead", {
        content_name: selectedService?.name ?? service ?? "Cleaning Service",
        currency: "AUD",
        value: estimate?.min ?? 0,
      })
    }

    setStatus("sent")
  }

  function reset() {
    setF(initial)
    setErrors({})
    setStatus("idle")
    setStep("quote")
  }

  const selected = services.find((s) => s.id === service)
  const showRooms = service !== "linen"
  const airbnbCount = service === "airbnb" ? getAirbnbCount(f.listings) : 1

  return (
    <section
      id="quote"
      aria-labelledby="quote-title"
      className={`${panelWrap} mt-0`}
    >
      <div className={`${panel} bg-teal text-white`}>
        <div
          className={`${panelInner} ${sectionY} grid gap-[clamp(40px,5vw,80px)] lg:grid-cols-12`}
        >
          {/* ── Intro / sidebar ── */}
          <div className="lg:col-span-4">
            <div className="lg:sticky lg:top-32">
              <Eyebrow tone="dark">Quick quote</Eyebrow>
              <h2
                id="quote-title"
                className="ff-geist mt-4 sm:mt-6 text-[clamp(28px,3.8vw,64px)] leading-[1.06] sm:leading-[1.04] tracking-[-0.02em] text-headline"
              >
                {step === "booking" ? (
                  <>
                    Ready to{" "}
                    <span className="ff-script text-turquoise-bright">book</span>?
                  </>
                ) : (
                  <>
                    Tell us about your{" "}
                    <span className="ff-script text-turquoise-bright">space</span>.
                  </>
                )}
              </h2>
              <p className="ff-geist mt-4 sm:mt-6 max-w-[420px] text-[16px] sm:text-[18px] leading-[1.6] text-white/75">
                {step === "booking"
                  ? "Confirm your details and we'll lock in your clean right away."
                  : "A few details are all we need to prepare a tailored quote for your property."}
              </p>

              {step === "quote" && (
                <ul className="mt-8 sm:mt-10 space-y-3 sm:space-y-4">
                  {[
                    "No obligation to book",
                    "Priced for your property and service",
                    "A real person reviews every request",
                  ].map((t) => (
                    <li
                      key={t}
                      className="ff-geist flex items-center gap-3 text-[15px] sm:text-[16px] text-white/90"
                    >
                      <span className="flex size-6 sm:size-7 shrink-0 items-center justify-center rounded-full bg-turquoise-bright/15 text-turquoise-bright">
                        <Check size={15} />
                      </span>
                      {t}
                    </li>
                  ))}
                </ul>
              )}

              {/* Step indicator */}
              <div className="mt-8 sm:mt-10 flex items-center gap-1">
                {(["Get estimate", "Book clean"] as const).map((label, i) => {
                  const active =
                    (i === 0 && step === "quote") ||
                    (i === 1 && step === "booking")
                  const done = i === 0 && step === "booking"
                  return (
                    <div key={label} className="flex items-center gap-2">
                      <span
                        className={`flex size-6 sm:size-7 shrink-0 items-center justify-center rounded-full text-[11px] sm:text-[12px] font-bold transition-colors ${
                          done
                            ? "bg-turquoise-bright text-teal"
                            : active
                              ? "bg-white text-teal"
                              : "bg-white/15 text-white/40"
                        }`}
                      >
                        {done ? <Check size={13} /> : i + 1}
                      </span>
                      <span
                        className={`ff-geist text-[12px] sm:text-[13px] ${
                          active || done ? "text-white" : "text-white/40"
                        }`}
                      >
                        {label}
                      </span>
                      {i < 1 && (
                        <span className="mx-1.5 sm:mx-2 text-white/25">→</span>
                      )}
                    </div>
                  )
                })}
              </div>

              <div className="mt-8 sm:mt-10 rounded-[20px] sm:rounded-[24px] bg-white/[0.06] p-4 sm:p-6 ring-1 ring-white/10">
                <p className="ff-geist text-[13px] sm:text-[14px] text-white/65">
                  Prefer to talk?
                </p>
                <a
                  href={PHONE_HREF}
                  className="ff-geist-semibold mt-1 block text-[20px] sm:text-[24px] leading-tight text-white hover:text-turquoise-bright"
                >
                  {PHONE_DISPLAY}
                </a>
              </div>
            </div>
          </div>

          {/* ── Form card ── */}
          <div className="lg:col-span-8">
            <div className="rounded-[20px] sm:rounded-[32px] bg-white p-4 sm:p-8 lg:p-12 text-ink shadow-[0_30px_80px_-30px_rgba(0,0,0,0.45)]">
              {status === "sent" ? (
                <div
                  ref={successRef}
                  tabIndex={-1}
                  role="status"
                  className="py-8 text-center outline-none sm:py-16"
                >
                  <span className="mx-auto flex size-16 items-center justify-center rounded-full bg-turquoise-bright text-teal">
                    <Check size={30} />
                  </span>
                  <h3 className="ff-geist mt-8 text-[clamp(26px,2.6vw,40px)] leading-tight text-ink">
                    Booking confirmed, {f.name.trim().split(" ")[0]}!
                  </h3>
                  <p className="ff-geist mx-auto mt-4 max-w-[460px] text-[16px] sm:text-[17px] leading-[1.6] text-muted">
                    Your{" "}
                    <span className="ff-geist-semibold text-ink">
                      {selected?.name}
                    </span>{" "}
                    request for {f.suburb} has been received. We will be in
                    touch by {f.contactMethod.toLowerCase()} to confirm your
                    appointment.
                  </p>
                  {estimate && (
                    <div className="mx-auto mt-6 max-w-[300px] rounded-[16px] bg-sand p-4">
                      <p className="ff-geist text-[13px] text-muted">
                        Your estimated price
                      </p>
                      <p className="ff-geist-semibold mt-1 text-[26px] sm:text-[28px] text-teal">
                        ${estimate.min} – ${estimate.max}
                        <span className="ff-geist ml-1 text-[13px] sm:text-[14px] font-normal text-muted">
                          AUD
                        </span>
                      </p>
                    </div>
                  )}
                  <div className="mt-8 sm:mt-10 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
                    <Button
                      as="button"
                      type="button"
                      variant="outline"
                      onClick={() => setShowProforma(true)}
                    >
                      Download Proforma Invoice
                    </Button>
                    <Button
                      as="button"
                      type="button"
                      variant="outline"
                      onClick={reset}
                    >
                      Start a new request
                    </Button>
                    <Button href={PHONE_HREF} variant="ink">
                      Call {PHONE_DISPLAY}
                    </Button>
                  </div>
                </div>
              ) : (
                <form
                  ref={formRef}
                  onSubmit={onSubmit}
                  noValidate
                  className="space-y-10 sm:space-y-12"
                >
                  {step === "quote" ? (
                    <>
                      {/* 01 Service */}
                      <div data-field="service">
                        <GroupHeading index="01" title="Service" />
                        <fieldset
                          aria-describedby={
                            errors.service
                              ? `${fid("service")}-error`
                              : undefined
                          }
                        >
                          <legend className="sr-only">
                            Which service do you need?
                          </legend>
                          <div className="grid gap-2.5 sm:gap-3 sm:grid-cols-2">
                            {services.map((s) => (
                              <label
                                key={s.id}
                                className="group relative cursor-pointer"
                              >
                                <input
                                  type="radio"
                                  name="service"
                                  value={s.id}
                                  checked={service === s.id}
                                  onChange={() => onServiceChange(s.id)}
                                  className="peer sr-only"
                                />
                                <span className="flex min-h-[72px] sm:min-h-[84px] items-center gap-3 sm:gap-4 rounded-[16px] sm:rounded-[18px] border border-teal/15 p-3 sm:p-4 pr-10 sm:pr-12 transition-colors hover:border-teal/35 peer-checked:border-turquoise peer-checked:bg-turquoise/10 peer-checked:ring-1 peer-checked:ring-turquoise peer-focus-visible:ring-4 peer-focus-visible:ring-turquoise/30">
                                  <img
                                    src={s.image}
                                    alt=""
                                    className="size-10 sm:size-12 shrink-0 rounded-[10px] sm:rounded-[12px] object-cover"
                                  />
                                  <span>
                                    <span className="ff-geist-semibold block text-[15px] sm:text-[16px] text-ink">
                                      {s.name}
                                    </span>
                                    <span className="ff-geist block text-[12px] sm:text-[13px] text-muted">
                                      {s.audience}
                                    </span>
                                  </span>
                                </span>
                                <span
                                  aria-hidden
                                  className="absolute right-3.5 sm:right-4 top-1/2 flex size-5 sm:size-6 -translate-y-1/2 items-center justify-center rounded-full border border-teal/20 text-transparent transition-colors peer-checked:border-teal peer-checked:bg-teal peer-checked:text-white"
                                >
                                  <Check size={13} />
                                </span>
                              </label>
                            ))}
                          </div>
                        </fieldset>
                        {errors.service && (
                          <p
                            id={`${fid("service")}-error`}
                            className="ff-geist mt-3 text-[13px] text-[#b4400b]"
                          >
                            {errors.service}
                          </p>
                        )}

                        {/* Service-specific questions */}
                        {service && (
                          <div
                            className="mt-6 space-y-6 rounded-[18px] sm:rounded-[20px] bg-sand/70 p-4 sm:p-6"
                            aria-live="polite"
                          >
                            {service === "house" && (
                              <Segmented
                                legend="How often would you like a clean?"
                                name="frequency"
                                options={[
                                  "One-off",
                                  "Weekly",
                                  "Fortnightly",
                                  "Monthly",
                                ]}
                                value={f.frequency}
                                onChange={(v) => set("frequency", v)}
                              />
                            )}

                            {service === "airbnb" && (
                              <>
                                <div className="grid gap-4 sm:grid-cols-2 sm:gap-5">
                                  <Field
                                    label="Number of listings"
                                    htmlFor={fid("listings")}
                                  >
                                    <Select
                                      id={fid("listings")}
                                      value={f.listings}
                                      onChange={(v) => {
                                        set("listings", v)
                                        const count = getAirbnbCount(v)
                                        setF((prev) => {
                                          const current = [...(prev.airbnbListings || [])]
                                          while (current.length < count) {
                                            current.push({
                                              propertyType: prev.propertyType || "House",
                                              bedrooms: prev.bedrooms || "2",
                                              bathrooms: prev.bathrooms || "1",
                                            })
                                          }
                                          return {
                                            ...prev,
                                            listings: v,
                                            airbnbListings: current,
                                          }
                                        })
                                      }}
                                      options={[
                                        "1",
                                        "2",
                                        "3",
                                        "4",
                                        "5+",
                                      ]}
                                    />
                                  </Field>
                                  <Field
                                    label="Typical turnovers"
                                    htmlFor={fid("turnovers")}
                                  >
                                    <Select
                                      id={fid("turnovers")}
                                      value={f.turnovers}
                                      onChange={(v) => set("turnovers", v)}
                                      options={[
                                        "Just once (one-off clean)",
                                        "A few per month",
                                        "Weekly",
                                        "Several per week",
                                        "Daily",
                                      ]}
                                    />
                                  </Field>
                                </div>
                                <label className="flex cursor-pointer items-center gap-3">
                                  <input
                                    type="checkbox"
                                    checked={f.linenSupply}
                                    onChange={(e) =>
                                      set("linenSupply", e.target.checked)
                                    }
                                    className="size-5 accent-[#123f4a]"
                                  />
                                  <span className="ff-geist text-[14px] sm:text-[15px] text-ink">
                                    Include linen laundering between stays
                                  </span>
                                </label>
                              </>
                            )}

                            {service === "linen" && (
                              <>
                                <div data-field="linenItems">
                                  <CheckChips
                                    id={fid("linenItems")}
                                    legend="What needs care?"
                                    options={[
                                      "Bed linen",
                                      "Towels",
                                      "Table linen",
                                      "Curtains",
                                      "Cushion & sofa covers",
                                    ]}
                                    values={f.linenItems}
                                    onToggle={(v) => toggle("linenItems", v)}
                                    error={errors.linenItems}
                                  />
                                </div>
                                <div className="grid gap-4 sm:grid-cols-2 sm:gap-5">
                                  <Field
                                    label="Approximate volume"
                                    htmlFor={fid("linenVolume")}
                                  >
                                    <Select
                                      id={fid("linenVolume")}
                                      value={f.linenVolume}
                                      onChange={(v) => set("linenVolume", v)}
                                      options={[
                                        "A single load",
                                        "A few loads",
                                        "Ongoing service",
                                      ]}
                                    />
                                  </Field>
                                  <Field
                                    label="Collection"
                                    htmlFor={fid("linenCollection")}
                                  >
                                    <Select
                                      id={fid("linenCollection")}
                                      value={f.linenCollection}
                                      onChange={(v) =>
                                        set("linenCollection", v)
                                      }
                                      options={[
                                        "Pick-up & delivery",
                                        "I will drop off",
                                      ]}
                                    />
                                  </Field>
                                </div>
                              </>
                            )}

                            {service === "lease" && (
                              <Field
                                label="Move-out or inspection date"
                                hint="Optional"
                                htmlFor={fid("moveOut")}
                                className="w-full sm:max-w-[320px]"
                              >
                                <input
                                  id={fid("moveOut")}
                                  type="date"
                                  value={f.moveOutDate}
                                  onChange={(e) =>
                                    set("moveOutDate", e.target.value)
                                  }
                                  className={inputBase}
                                />
                              </Field>
                            )}
                          </div>
                        )}
                      </div>

                      {/* 02 Property */}
                      <div>
                        <GroupHeading
                          index="02"
                          title={
                            service === "linen" ? "Location" : "Property details"
                          }
                        />
                        <div className="space-y-6">
                          {showRooms && (
                            service === "airbnb" && airbnbCount > 1 ? (
                              <div className="space-y-4">
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 sm:p-4 rounded-[14px] bg-teal/5 border border-teal/15">
                                  <div>
                                    <p className="ff-geist-medium text-[13px] sm:text-[14px] text-teal">
                                      Configuring {airbnbCount} Airbnb listings
                                    </p>
                                    <p className="ff-geist text-[11px] sm:text-[12px] text-muted">
                                      Choose bedrooms &amp; bathrooms independently for each property
                                    </p>
                                  </div>

                                  <label className="flex items-center gap-2 cursor-pointer select-none text-[12px] sm:text-[13px] ff-geist-medium text-teal bg-white border border-teal/20 rounded-full px-3.5 py-1.5 shadow-2xs hover:bg-sand/60 transition-colors shrink-0">
                                    <input
                                      type="checkbox"
                                      checked={f.airbnbSameDetails}
                                      onChange={(e) => toggleAirbnbSameDetails(e.target.checked)}
                                      className="size-4 accent-[#123f4a] rounded cursor-pointer"
                                    />
                                    <span>Use same details for all listings</span>
                                  </label>
                                </div>

                                {f.airbnbSameDetails ? (
                                  <div className="rounded-[16px] border border-teal/15 bg-white p-4 sm:p-5 shadow-2xs space-y-4">
                                    <div className="flex items-center justify-between border-b border-teal/10 pb-3">
                                      <span className="ff-geist-bold text-[14px] text-teal">
                                        All {airbnbCount} Listings (Shared Property Specs)
                                      </span>
                                      <span className="ff-geist text-[11px] text-muted">
                                        Applied to Listing 1 through {airbnbCount}
                                      </span>
                                    </div>

                                    <Segmented
                                      legend="Property type"
                                      name="airbnbSharedPropertyType"
                                      options={["House", "Apartment / unit", "Townhouse"]}
                                      value={f.airbnbListings?.[0]?.propertyType || f.propertyType}
                                      onChange={(v) => updateAirbnbListing(0, "propertyType", v)}
                                    />

                                    <div className="grid grid-cols-1 min-[400px]:grid-cols-2 gap-3.5 sm:gap-5">
                                      <Field label="Bedrooms per listing" htmlFor={fid("airbnbSharedBeds")}>
                                        <Select
                                          id={fid("airbnbSharedBeds")}
                                          value={f.airbnbListings?.[0]?.bedrooms || f.bedrooms}
                                          onChange={(v) => updateAirbnbListing(0, "bedrooms", v)}
                                          options={["Studio", "1", "2", "3", "4", "5+"]}
                                        />
                                      </Field>
                                      <Field label="Bathrooms per listing" htmlFor={fid("airbnbSharedBaths")}>
                                        <Select
                                          id={fid("airbnbSharedBaths")}
                                          value={f.airbnbListings?.[0]?.bathrooms || f.bathrooms}
                                          onChange={(v) => updateAirbnbListing(0, "bathrooms", v)}
                                          options={["1", "2", "3", "4+"]}
                                        />
                                      </Field>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="space-y-4">
                                    {Array.from({ length: airbnbCount }).map((_, idx) => {
                                      const listing = f.airbnbListings?.[idx] || {
                                        propertyType: f.propertyType || "House",
                                        bedrooms: idx === 0 ? f.bedrooms || "2" : "1",
                                        bathrooms: "1",
                                      }
                                      const price = airbnbPrices[listing.bedrooms]

                                      return (
                                        <div
                                          key={idx}
                                          className="rounded-[16px] border border-teal/15 bg-white p-4 sm:p-5 shadow-2xs space-y-4"
                                        >
                                          <div className="flex items-center justify-between border-b border-teal/10 pb-3">
                                            <div className="flex items-center gap-2">
                                              <span className="flex size-6 items-center justify-center rounded-full bg-teal text-white text-[12px] font-bold">
                                                {idx + 1}
                                              </span>
                                              <span className="ff-geist-bold text-[14px] text-ink">
                                                Listing {idx + 1}
                                              </span>
                                            </div>
                                            {price && (
                                              <span className="ff-geist-medium text-[11px] sm:text-[12px] text-teal bg-teal/5 px-2.5 py-1 rounded-full border border-teal/10">
                                                Est: ${price.min}–${price.max} AUD / clean
                                              </span>
                                            )}
                                          </div>

                                          <Segmented
                                            legend={`Listing ${idx + 1} Property type`}
                                            name={`airbnbPropType_${idx}`}
                                            options={["House", "Apartment / unit", "Townhouse"]}
                                            value={listing.propertyType}
                                            onChange={(v) => updateAirbnbListing(idx, "propertyType", v)}
                                          />

                                          <div className="grid grid-cols-1 min-[400px]:grid-cols-2 gap-3.5 sm:gap-5">
                                            <Field
                                              label={`Listing ${idx + 1} Bedrooms`}
                                              htmlFor={fid(`airbnbBeds_${idx}`)}
                                            >
                                              <Select
                                                id={fid(`airbnbBeds_${idx}`)}
                                                value={listing.bedrooms}
                                                onChange={(v) => updateAirbnbListing(idx, "bedrooms", v)}
                                                options={["Studio", "1", "2", "3", "4", "5+"]}
                                              />
                                            </Field>
                                            <Field
                                              label={`Listing ${idx + 1} Bathrooms`}
                                              htmlFor={fid(`airbnbBaths_${idx}`)}
                                            >
                                              <Select
                                                id={fid(`airbnbBaths_${idx}`)}
                                                value={listing.bathrooms}
                                                onChange={(v) => updateAirbnbListing(idx, "bathrooms", v)}
                                                options={["1", "2", "3", "4+"]}
                                              />
                                            </Field>
                                          </div>
                                        </div>
                                      )
                                    })}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <>
                                <Segmented
                                  legend="Property type"
                                  name="propertyType"
                                  options={[
                                    "House",
                                    "Apartment / unit",
                                    "Townhouse",
                                  ]}
                                  value={f.propertyType}
                                  onChange={(v) => set("propertyType", v)}
                                />
                                <div className="grid grid-cols-1 min-[400px]:grid-cols-2 gap-3.5 sm:gap-5">
                                  <Field
                                    label="Bedrooms"
                                    htmlFor={fid("bedrooms")}
                                  >
                                    <Select
                                      id={fid("bedrooms")}
                                      value={f.bedrooms}
                                      onChange={(v) => set("bedrooms", v)}
                                      options={[
                                        "Studio",
                                        "1",
                                        "2",
                                        "3",
                                        "4",
                                        "5+",
                                      ]}
                                    />
                                  </Field>
                                  <Field
                                    label="Bathrooms"
                                    htmlFor={fid("bathrooms")}
                                  >
                                    <Select
                                      id={fid("bathrooms")}
                                      value={f.bathrooms}
                                      onChange={(v) => set("bathrooms", v)}
                                      options={["1", "2", "3", "4+"]}
                                    />
                                  </Field>
                                </div>
                              </>
                            )
                          )}
                          <div data-field="suburb">
                            <Field
                              label={
                                service === "airbnb" && airbnbCount > 1
                                  ? "Primary suburb or area"
                                  : "Suburb or postcode"
                              }
                              hint={
                                service === "airbnb" && airbnbCount > 1
                                  ? "Multiple suburbs can be separated by commas"
                                  : undefined
                              }
                              required
                              error={errors.suburb}
                              htmlFor={fid("suburb")}
                            >
                              <input
                                id={fid("suburb")}
                                value={f.suburb}
                                onChange={(e) =>
                                  set("suburb", e.target.value)
                                }
                                placeholder="e.g. Richmond 3121"
                                autoComplete="postal-code"
                                aria-invalid={!!errors.suburb}
                                aria-describedby={
                                  errors.suburb
                                    ? `${fid("suburb")}-error`
                                    : undefined
                                }
                                className={inputBase}
                              />
                            </Field>
                          </div>

                          {/* Additional services (Optional) */}
                          <div className="pt-4 border-t border-teal/10">
                            <div className="mb-2 flex items-baseline justify-between">
                              <span className="ff-geist-medium text-[14px] text-ink">
                                Additional services
                              </span>
                              <span className="ff-geist text-[12px] text-muted">
                                Optional
                              </span>
                            </div>

                            {service === "lease" && (
                              <div className="mb-3.5 rounded-[12px] border border-teal/20 bg-teal/5 p-3 sm:px-4 text-[12px] sm:text-[13px] text-teal flex items-start gap-2.5">
                                <span className="text-base leading-none text-teal">✓</span>
                                <p className="ff-geist leading-snug">
                                  <strong className="ff-geist-medium">Included in your standard End of Lease Clean:</strong> Full kitchen, inside oven &amp; stove, rangehood, bathrooms, shower screens, toilets &amp; deep inspection clean.
                                </p>
                              </div>
                            )}

                            {service === "house" && (
                              <div className="mb-3.5 rounded-[12px] border border-teal/20 bg-teal/5 p-3 sm:px-4 text-[12px] sm:text-[13px] text-teal flex items-start gap-2.5">
                                <span className="text-base leading-none text-teal">ℹ</span>
                                <p className="ff-geist leading-snug">
                                  <strong className="ff-geist-medium">Standard House Cleaning Kitchen Scope:</strong> Covers bench tops, splashbacks, sink &amp; exterior wipe down. <strong className="ff-geist-medium">Inside oven</strong> and <strong className="ff-geist-medium">kitchen exhaust / rangehood</strong> are not included in the standard clean and can be selected below as optional extras.
                                </p>
                              </div>
                            )}

                            <p className="ff-geist mb-3 text-[13px] text-muted">
                              {service === "lease"
                                ? "Select optional specialized extras for your bond clean:"
                                : "Select any extra services you would like included:"}
                            </p>
                            <CheckChips
                              id={fid("additionalServices")}
                              legend="Add-on services"
                              options={
                                service === "lease"
                                  ? ["Steam Cleaning", "Wall Cleaning"]
                                  : [
                                      "Oven deep clean",
                                      "Kitchen exhaust / rangehood",
                                      "Carpet steam clean",
                                      "Inside fridge & freezer",
                                      "Window tracks & screens",
                                      "Wall spot cleaning",
                                      "Inside cupboards & cabinets",
                                      "Balcony / patio clean",
                                    ]
                              }
                              values={f.additionalServices}
                              onToggle={(v) => toggle("additionalServices", v)}
                            />

                            {/* Selected add-ons with dynamic quantity steppers */}
                            {f.additionalServices.length > 0 && (
                              <div className="mt-3.5 rounded-[16px] border border-teal/15 bg-sand/70 p-3.5 sm:p-4.5 text-[13px] transition-all duration-200">
                                <div className="flex items-center justify-between mb-3">
                                  <p className="ff-geist-medium text-[13px] sm:text-[14px] text-ink">
                                    Selected add-ons &amp; quantities:
                                  </p>
                                  <span className="ff-geist text-[11px] sm:text-[12px] text-muted">
                                    Adjust quantities below
                                  </span>
                                </div>

                                <div className="space-y-2.5">
                                  {f.additionalServices.map((extra) => {
                                    const qty = f.addonQuantities?.[extra] || 1
                                    const unitPrice = additionalServicePrices[extra] ?? 0
                                    const unit = addonUnits[extra] || { singular: "item", plural: "items" }
                                    const unitLabel = qty === 1 ? unit.singular : unit.plural
                                    const total = unitPrice * qty

                                    return (
                                      <div
                                        key={extra}
                                        className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 rounded-[12px] bg-white p-3 sm:px-4 sm:py-3 border border-teal/10 shadow-xs"
                                      >
                                        <div className="min-w-0">
                                          <p className="ff-geist-medium text-[13px] sm:text-[14px] leading-tight text-ink truncate">
                                            {extra}
                                          </p>
                                          <p className="ff-geist text-[11px] sm:text-[12px] text-muted">
                                            ${unitPrice} AUD per {unit.singular}
                                            {extra === "Steam Cleaning" && " (carpet or upholstery steam cleaning)"}
                                            {extra === "Wall Cleaning" && " (additional wall wash & spot removal)"}
                                            {extra === "Oven deep clean" && " (interior oven cavity, racks & glass)"}
                                            {extra === "Kitchen exhaust / rangehood" && " (exhaust filters degreased & rangehood wiped)"}
                                          </p>
                                        </div>

                                        <div className="flex items-center justify-between sm:justify-end gap-3 pt-1.5 sm:pt-0 border-t border-teal/5 sm:border-0 shrink-0">
                                          {/* Stepper with - and + */}
                                          <div className="flex items-center rounded-full border border-teal/20 bg-sand/60 p-0.5 shadow-xs">
                                            <button
                                              type="button"
                                              onClick={() => updateAddonQty(extra, -1)}
                                              disabled={qty <= 1}
                                              aria-label={`Decrease ${extra} quantity`}
                                              className="flex size-7 items-center justify-center rounded-full text-teal transition-colors hover:bg-white active:scale-95 disabled:cursor-not-allowed disabled:opacity-30"
                                            >
                                              <svg
                                                width="11"
                                                height="11"
                                                viewBox="0 0 24 24"
                                                fill="none"
                                                stroke="currentColor"
                                                strokeWidth="2.5"
                                                strokeLinecap="round"
                                              >
                                                <path d="M5 12h14" />
                                              </svg>
                                            </button>

                                            <span className="ff-geist-bold min-w-[32px] text-center text-[12px] sm:text-[13px] text-teal select-none px-1">
                                              {qty} {unitLabel}
                                            </span>

                                            <button
                                              type="button"
                                              onClick={() => updateAddonQty(extra, 1)}
                                              aria-label={`Increase ${extra} quantity`}
                                              className="flex size-7 items-center justify-center rounded-full text-teal transition-colors hover:bg-white active:scale-95"
                                            >
                                              <svg
                                                width="11"
                                                height="11"
                                                viewBox="0 0 24 24"
                                                fill="none"
                                                stroke="currentColor"
                                                strokeWidth="2.5"
                                                strokeLinecap="round"
                                              >
                                                <path d="M12 5v14m-7-7h14" />
                                              </svg>
                                            </button>
                                          </div>

                                          <span className="ff-geist-semibold min-w-[75px] text-right text-[13px] sm:text-[14px] text-teal whitespace-nowrap">
                                            +${total} AUD
                                          </span>
                                        </div>
                                      </div>
                                    )
                                  })}
                                </div>
                              </div>
                            )}

                            <div className="mt-3">
                              <input
                                id={fid("customAdditionalService")}
                                value={f.customAdditionalService}
                                onChange={(e) =>
                                  set("customAdditionalService", e.target.value)
                                }
                                placeholder="Other specific request or add-on (optional)…"
                                className={inputBase}
                              />
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* 03 Instant estimate */}
                      <div>
                        <GroupHeading index="03" title="Your instant estimate" />
                        <EstimatePanel
                          estimate={estimate}
                          service={service}
                          frequency={f.frequency}
                          onOpenProforma={() => setShowProforma(true)}
                        />
                      </div>

                      {/* Proceed CTA */}
                      <div className="flex flex-col gap-4 border-t border-teal/10 pt-6 sm:pt-8 sm:flex-row sm:items-center sm:justify-between">
                        <p className="ff-geist max-w-[360px] text-[13px] leading-[1.55] text-muted">
                          Happy with your estimate? Proceed to confirm your booking.
                        </p>
                        <Button
                          as="button"
                          type="submit"
                          arrow
                          className="w-full sm:w-auto sm:min-w-[240px]"
                        >
                          Proceed to Booking →
                        </Button>
                      </div>
                    </>
                  ) : (
                    <BookingStep
                      f={f}
                      set={set}
                      errors={errors}
                      fid={fid}
                      estimate={estimate}
                      service={service}
                      status={status}
                      onBack={() => setStep("quote")}
                      onOpenProforma={() => setShowProforma(true)}
                    />
                  )}
                </form>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Proforma Invoice Modal */}
      <ProformaModal
        isOpen={showProforma}
        onClose={() => setShowProforma(false)}
        service={service}
        estimate={estimate}
        f={f}
      />
    </section>
  )
}
