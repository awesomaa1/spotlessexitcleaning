import { useState, useEffect, useId, useRef } from "react"
import { toPng } from "html-to-image"
import {
  PHONE_DISPLAY,
  services,
  type ServiceId,
} from "../data/content"
import { Close } from "./Icons"
import Logo from "./Logo"

type PriceRange = { min: number; max: number }

type AddonUnit = { singular: string; plural: string }

const addonUnits: Record<string, AddonUnit> = {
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

const airbnbPrices: Record<string, PriceRange> = {
  Studio: { min: 75, max: 95 },
  "1": { min: 90, max: 120 },
  "2": { min: 120, max: 160 },
  "3": { min: 160, max: 210 },
  "4": { min: 200, max: 270 },
  "5+": { min: 240, max: 320 },
}

function getAirbnbCount(listings?: string): number {
  if (!listings) return 1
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

const serviceScopes: Record<string, string[]> = {
  lease: [
    "Complete end-of-lease bond inspection standard cleaning throughout property",
    "Kitchen: Full oven, stove, rangehood, bench tops, sinks, splashback, and cupboards deep degreased",
    "Bathrooms: Shower recess, bath, tiles, mirrors, and toilets descaled & disinfected",
    "All accessible skirting boards, window sills, door frames, and light switches wiped",
    "Hard floors vacuumed & wet-mopped; carpets thoroughly vacuumed with commercial suction",
    "Internal cobweb removal & high dusting throughout",
  ],
  house: [
    "General residential maintenance deep clean across all nominated rooms",
    "Kitchen cleaning: Surfaces disinfected, sinks polished, stove wiped (oven & rangehood/exhaust excluded)",
    "Bathrooms & toilets: Sinks, vanities, mirrors, shower screens & toilets sanitised",
    "Living & bedroom areas: Surfaces dusted, tidied, and wiped",
    "All floors vacuumed thoroughly and hard floors mopped with eco-safe disinfectant",
    "Bin emptying and fresh room reset",
  ],
  airbnb: [
    "Complete short-stay turnover clean between guest check-out and check-in",
    "Linen strip and fresh bed dressing to hotel presentation standards",
    "Full bathroom sanitisation, restocking of amenities and presentation checks",
    "Kitchen turnover: Crockery, cookware, sink, and fridge check",
    "Surface disinfection, floor vacuum & mop, and outdoor entryway swept",
    "Property condition check and damage/loss report if required",
  ],
  linen: [
    "Specialised commercial wash, gentle dry, iron & crisp fold service",
    "Bed linen sets (flat sheets, fitted sheets, pillowcases, duvet covers)",
    "Plush bath towels, hand towels, bath mats, and face washers",
    "Hygienically packaged and sealed for delivery or collection",
  ],
}

export type ProformaProps = {
  isOpen: boolean
  onClose: () => void
  service: ServiceId | null
  estimate: PriceRange | null
  f: {
    name: string
    suburb: string
    address: string
    email: string
    phone: string
    propertyType: string
    bedrooms: string
    bathrooms: string
    frequency: string
    turnovers?: string
    preferredDate: string
    moveOutDate: string
    listings?: string
    airbnbListings?: AirbnbListing[]
    additionalServices: string[]
    addonQuantities: Record<string, number>
    customAdditionalService: string
    notes: string
  }
}

export default function ProformaModal({
  isOpen,
  onClose,
  service,
  estimate,
  f,
}: ProformaProps) {
  const modalRef = useRef<HTMLDivElement>(null)
  const documentRef = useRef<HTMLDivElement>(null)
  const idPrefix = useId().replace(/:/g, "")
  const [isGeneratingPng, setIsGeneratingPng] = useState(false)
  const airbnbCount = service === "airbnb" ? getAirbnbCount(f.listings) : 1

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && isOpen) {
        onClose()
      }
    }
    if (isOpen) {
      document.body.style.overflow = "hidden"
      window.addEventListener("keydown", handleKeyDown)
    } else {
      document.body.style.overflow = ""
    }
    return () => {
      document.body.style.overflow = ""
      window.removeEventListener("keydown", handleKeyDown)
    }
  }, [isOpen, onClose])

  if (!isOpen) return null

  const selectedService = services.find((s) => s.id === service)
  const dateStr = new Date().toLocaleDateString("en-AU", {
    day: "numeric",
    month: "short",
    year: "numeric",
  })
  const refCode = `EST-${idPrefix.slice(0, 4).toUpperCase()}-${new Date().getFullYear()}`
  const scopeItems = serviceScopes[service ?? "lease"] ?? serviceScopes.lease

  const handlePrint = () => {
    window.print()
  }

  const handleDownloadPng = async () => {
    if (!documentRef.current || isGeneratingPng) return
    setIsGeneratingPng(true)

    try {
      const node = documentRef.current

      // Generate crystal-clear 2x retina PNG image
      const dataUrl = await toPng(node, {
        quality: 0.98,
        pixelRatio: 2,
        backgroundColor: "#ffffff",
        cacheBust: true,
      })

      const fileName = `Spotless-Estimate-${refCode}.png`
      const link = document.createElement("a")
      link.download = fileName
      link.href = dataUrl
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
    } catch (err) {
      console.error("Error generating estimate PNG:", err)
      // Fallback to print dialog if canvas rendering fails
      window.print()
    } finally {
      setIsGeneratingPng(false)
    }
  }

  // Calculate base clean estimate by subtracting add-on costs
  const addonTotal = (f.additionalServices ?? []).reduce((acc, extra) => {
    const qty = f.addonQuantities?.[extra] || 1
    return acc + (additionalServicePrices[extra] ?? 0) * qty
  }, 0)

  const baseMin = estimate ? Math.max(0, estimate.min - addonTotal) : 0
  const baseMax = estimate ? Math.max(0, estimate.max - addonTotal) : 0

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Proforma Estimate Sheet and Scope of Work"
      className="fixed inset-0 z-[120] flex items-center justify-center p-3 sm:p-6 overflow-y-auto bg-ink/75 backdrop-blur-md transition-opacity duration-200"
    >
      {/* Background dismissal click */}
      <div
        className="fixed inset-0 print:hidden"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Main modal container */}
      <div
        ref={modalRef}
        className="relative z-10 w-full max-w-4xl max-h-[92vh] flex flex-col rounded-[22px] bg-white shadow-2xl overflow-hidden print:max-h-none print:shadow-none print:rounded-none print:w-full print:m-0"
      >
        {/* Sticky action toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-teal/10 bg-sand/60 px-4 sm:px-6 py-3.5 print:hidden">
          <div className="flex items-center gap-2">
            <span className="flex size-7 items-center justify-center rounded-full bg-teal text-white">
              <svg
                width="14"
                height="14"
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
            </span>
            <span className="ff-geist-semibold text-[14px] sm:text-[15px] text-ink">
              Official Estimate Sheet
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5">
            {/* Primary Action: Download PNG */}
            <button
              type="button"
              onClick={handleDownloadPng}
              disabled={isGeneratingPng}
              className="ff-geist-medium inline-flex items-center gap-2 rounded-full bg-teal px-4 sm:px-5 py-2 text-[13px] text-white shadow-xs transition-all hover:bg-ink active:scale-95 disabled:opacity-60 cursor-pointer"
            >
              {isGeneratingPng ? (
                <>
                  <svg
                    className="animate-spin -ml-0.5 size-4 text-white"
                    xmlns="http://www.w3.org/2000/svg"
                    fill="none"
                    viewBox="0 0 24 24"
                  >
                    <circle
                      className="opacity-25"
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="4"
                    />
                    <path
                      className="opacity-75"
                      fill="currentColor"
                      d="M4 12a8 8 0 018-8v8H4z"
                    />
                  </svg>
                  <span>Generating PNG…</span>
                </>
              ) : (
                <>
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                    <circle cx="8.5" cy="8.5" r="1.5" />
                    <polyline points="21 15 16 10 5 21" />
                  </svg>
                  <span>Download PNG Estimate</span>
                </>
              )}
            </button>

            {/* Secondary Action: Print / PDF */}
            <button
              type="button"
              onClick={handlePrint}
              title="Print or Save as PDF"
              className="ff-geist-medium hidden sm:inline-flex items-center gap-1.5 rounded-full border border-teal/20 bg-white px-3.5 py-2 text-[13px] text-ink transition-colors hover:bg-sand"
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polyline points="6 9 6 2 18 2 18 9" />
                <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
                <rect x="6" y="14" width="12" height="8" />
              </svg>
              <span>PDF / Print</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close estimate sheet"
              className="flex size-9 items-center justify-center rounded-full text-muted transition-colors hover:bg-teal/10 hover:text-ink cursor-pointer"
            >
              <Close size={18} />
            </button>
          </div>
        </div>

        {/* Scrollable Document Area */}
        <div className="overflow-y-auto overflow-x-auto p-4 sm:p-8 print:p-0 print:overflow-visible text-ink ff-geist bg-gray-50/50">
          {/* Printable / Exportable Document Node */}
          <div
            ref={documentRef}
            id="proforma-document"
            className="w-full min-w-[620px] sm:min-w-0 max-w-[820px] mx-auto bg-white p-6 sm:p-9 rounded-[18px] sm:rounded-[20px] border border-teal/15 shadow-sm space-y-7 print:border-0 print:shadow-none print:p-0 print:m-0"
          >
            {/* Header / Brand lockup */}
            <div className="flex items-start justify-between gap-6 border-b border-teal/15 pb-6">
              <div>
                {/* Official Spotless Exit Cleaning Brand Logo */}
                <div className="pb-1">
                  <Logo variant="dark" size="sheet" asLink={false} />
                </div>

                <p className="text-[11px] text-muted uppercase tracking-wider mt-3 font-medium">
                  Professional Cleaning Services · Melbourne, VIC
                </p>
                <p className="text-[12.5px] text-muted mt-0.5">
                  Tel: {PHONE_DISPLAY} · Email: bookings@spotlesscleaning.com.au
                </p>
              </div>

              <div className="text-right shrink-0">
                <span className="inline-block rounded-md bg-[#e2f7f5] px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-teal">
                  ESTIMATE SHEET
                </span>
                <p className="ff-geist-bold text-[20px] sm:text-[23px] text-ink mt-1.5 tracking-tight">
                  {refCode}
                </p>
                <p className="text-[12px] text-muted mt-0.5">Date: {dateStr}</p>
                <p className="text-[12px] text-muted">Valid for 30 days</p>
              </div>
            </div>

            {/* Client & Specs Details Card */}
            <div className="grid grid-cols-2 gap-6 rounded-[16px] bg-sand/40 border border-teal/10 p-5 text-[13px]">
              <div>
                <p className="ff-geist-semibold text-[11px] uppercase tracking-wider text-muted mb-1">
                  Client &amp; Location
                </p>
                <p className="ff-geist-bold text-[16px] text-ink">
                  {f.name.trim() || "Prospective Client"}
                </p>
                <p className="text-muted mt-0.5">
                  {f.address ? `${f.address}, ` : ""}
                  {f.suburb ? `${f.suburb}, VIC` : "Melbourne, VIC"}
                </p>
                {f.phone && <p className="text-muted mt-0.5">Tel: {f.phone}</p>}
                {f.email && <p className="text-muted mt-0.5">Email: {f.email}</p>}
              </div>

              <div>
                <p className="ff-geist-semibold text-[11px] uppercase tracking-wider text-muted mb-1">
                  Service &amp; Property Specs
                </p>
                <p className="ff-geist-bold text-[16px] text-teal">
                  {selectedService?.name ?? "General Clean"}
                </p>
                {service === "airbnb" && airbnbCount > 1 ? (
                  <div className="text-muted mt-0.5 space-y-0.5">
                    <p className="font-semibold text-ink">
                      Portfolio: {airbnbCount} Airbnb Listings
                    </p>
                    {f.airbnbListings?.slice(0, airbnbCount).map((l, i) => (
                      <p key={i} className="text-[12px]">
                        • Listing {i + 1}: {l.bedrooms} Bed · {l.bathrooms} Bath ({l.propertyType})
                      </p>
                    ))}
                  </div>
                ) : (
                  <p className="text-muted mt-0.5">
                    Property: {f.propertyType || "Residential"}
                    {service !== "linen" && (
                      <> · {f.bedrooms} Bed · {f.bathrooms} Bath</>
                    )}
                  </p>
                )}
                {service === "house" && f.frequency && (
                  <p className="text-muted mt-0.5">Frequency: {f.frequency}</p>
                )}
                {service === "airbnb" && f.turnovers && (
                  <p className="text-muted mt-0.5">Turnovers: {f.turnovers}</p>
                )}
                {(f.preferredDate || f.moveOutDate) && (
                  <p className="text-muted mt-0.5">
                    Target Date: {f.preferredDate || f.moveOutDate}
                  </p>
                )}
              </div>
            </div>

            {/* SECTION 1: ITEMIZED RATES & CALCULATION BREAKDOWN */}
            <div>
              <h3 className="ff-geist-bold text-[14px] sm:text-[15px] uppercase tracking-wider text-ink mb-3">
                Itemized Rates &amp; Calculation Breakdown
              </h3>
              <div className="overflow-hidden rounded-[14px] border border-teal/15 bg-white">
                <table className="w-full text-left text-[13px]">
                  <thead className="bg-sand/60 text-[11px] uppercase tracking-wider text-muted border-b border-teal/10">
                    <tr>
                      <th className="py-3 px-4 font-semibold">Item &amp; Service Description</th>
                      <th className="py-3 px-4 text-center font-semibold">Qty / Scope</th>
                      <th className="py-3 px-4 text-right font-semibold">Unit Rate</th>
                      <th className="py-3 px-4 text-right font-semibold">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-teal/10 bg-white">
                    {/* Base Service Clean (or Multi-listing Airbnb) */}
                    {service === "airbnb" && airbnbCount > 1 ? (
                      f.airbnbListings?.slice(0, airbnbCount).map((l, i) => {
                        const price = airbnbPrices[l.bedrooms] ?? { min: 120, max: 160 }
                        return (
                          <tr key={i}>
                            <td className="py-3.5 px-4 font-medium text-ink">
                              Listing {i + 1} – Airbnb Turnover Clean
                              <span className="block text-[11px] text-muted font-normal mt-0.5">
                                {l.propertyType} ({l.bedrooms} bedrooms, {l.bathrooms} bathrooms)
                              </span>
                            </td>
                            <td className="py-3.5 px-4 text-center text-muted">
                              1 Listing
                            </td>
                            <td className="py-3.5 px-4 text-right text-muted">
                              ${price.min} – ${price.max} AUD
                            </td>
                            <td className="py-3.5 px-4 text-right font-semibold text-ink">
                              ${price.min} – ${price.max} AUD
                            </td>
                          </tr>
                        )
                      })
                    ) : (
                      <tr>
                        <td className="py-3.5 px-4 font-medium text-ink">
                          {selectedService?.name} – Base Scope Clean
                          <span className="block text-[11px] text-muted font-normal mt-0.5">
                            {f.propertyType || "Residential"}
                            {service !== "linen"
                              ? ` (${f.bedrooms} bedrooms, ${f.bathrooms} bathrooms)`
                              : ""}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-center text-muted">
                          1 Property
                        </td>
                        <td className="py-3.5 px-4 text-right text-muted">
                          ${baseMin} – ${baseMax} AUD
                        </td>
                        <td className="py-3.5 px-4 text-right font-semibold text-ink">
                          ${baseMin} – ${baseMax} AUD
                        </td>
                      </tr>
                    )}

                    {/* Frequency Discount note */}
                    {service === "house" &&
                      (f.frequency === "Weekly" ||
                        f.frequency === "Fortnightly") && (
                        <tr className="bg-teal/[0.03]">
                          <td className="py-3 px-4 text-teal font-medium">
                            {f.frequency} Service Commitment Discount
                            <span className="block text-[11px] text-muted font-normal mt-0.5">
                              {f.frequency === "Weekly"
                                ? "10% regular service discount applied"
                                : "5% regular service discount applied"}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-center text-muted">
                            Recurring
                          </td>
                          <td className="py-3 px-4 text-right text-muted">
                            {f.frequency === "Weekly" ? "-10%" : "-5%"}
                          </td>
                          <td className="py-3 px-4 text-right text-teal font-semibold">
                            Applied
                          </td>
                        </tr>
                      )}

                    {/* Selected Add-ons with Quantity and Unit Rate */}
                    {f.additionalServices.map((addon) => {
                      const qty = f.addonQuantities?.[addon] || 1
                      const unit = addonUnits[addon] || {
                        singular: "item",
                        plural: "items",
                      }
                      const unitLabel =
                        qty === 1 ? unit.singular : unit.plural
                      const rate = additionalServicePrices[addon] ?? 0
                      const lineTotal = rate * qty

                      return (
                        <tr key={addon}>
                          <td className="py-3.5 px-4 font-medium text-ink">
                            + {addon}
                            <span className="block text-[11px] text-muted font-normal mt-0.5">
                              {addon === "Steam Cleaning"
                                ? "Carpet or upholstery hot water steam extraction"
                                : addon === "Wall Cleaning"
                                  ? "Wall wash, spot & scuff mark cleaning"
                                  : addon === "Oven deep clean"
                                    ? "Internal oven cavity, wire racks & glass door deep clean"
                                    : addon === "Kitchen exhaust / rangehood"
                                      ? "Rangehood exhaust filters degreased & canopy wiped"
                                      : "Optional service add-on"}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-center text-teal font-semibold">
                            {qty} {unitLabel}
                          </td>
                          <td className="py-3.5 px-4 text-right text-muted">
                            ${rate} AUD / {unit.singular}
                          </td>
                          <td className="py-3.5 px-4 text-right font-semibold text-teal">
                            +${lineTotal} AUD
                          </td>
                        </tr>
                      )
                    })}

                    {/* Custom Request */}
                    {f.customAdditionalService.trim() && (
                      <tr>
                        <td className="py-3 px-4 text-ink">
                          Custom Request: {f.customAdditionalService.trim()}
                        </td>
                        <td className="py-3 px-4 text-center text-muted">1</td>
                        <td className="py-3 px-4 text-right text-muted">TBD</td>
                        <td className="py-3 px-4 text-right text-muted">
                          Quote on inspection
                        </td>
                      </tr>
                    )}
                  </tbody>
                  <tfoot className="bg-sand/60 border-t-2 border-teal/20 text-ink">
                    <tr>
                      <td
                        colSpan={3}
                        className="py-4 px-4 text-right ff-geist-bold text-[14px] sm:text-[15px]"
                      >
                        Total Estimated Amount:
                      </td>
                      <td className="py-4 px-4 text-right ff-geist-bold text-[18px] sm:text-[20px] text-teal whitespace-nowrap">
                        {estimate
                          ? `$${estimate.min} – $${estimate.max} AUD`
                          : "Contact for Quote"}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            {/* SECTION 2: DETAILED SCOPE OF WORK INCLUDED */}
            <div>
              <div className="flex items-center gap-2 mb-3">
                <span className="flex size-5 items-center justify-center rounded-full bg-teal text-white text-[11px] font-bold">
                  ✓
                </span>
                <h3 className="ff-geist-bold text-[14px] sm:text-[15px] uppercase tracking-wider text-ink">
                  Detailed Scope of Work Included
                </h3>
              </div>
              <div className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-[16px] border border-teal/10 bg-white p-5 text-[12.5px] sm:text-[13px] text-muted">
                {scopeItems.map((item, idx) => (
                  <div key={idx} className="flex items-start gap-2.5">
                    <span className="text-teal font-bold text-base leading-none select-none">
                      •
                    </span>
                    <span className="leading-snug">{item}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* SECTION 3: TERMS & GUARANTEES */}
            <div className="rounded-[16px] border border-teal/10 bg-sand/40 p-5 text-[12px] text-muted space-y-2">
              <p className="ff-geist-bold text-ink uppercase tracking-wider text-[11px]">
                Terms &amp; Guarantees:
              </p>
              <ul className="space-y-1.5 pl-0.5">
                <li className="flex items-start gap-2">
                  <span className="text-teal text-sm leading-none">•</span>
                  <span>
                    <strong className="text-ink font-semibold">100% Satisfaction Guarantee:</strong> In the event of any missed items identified during the agent or landlord inspection, we re-attend within 72 hours free of charge.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-teal text-sm leading-none">•</span>
                  <span>
                    <strong className="text-ink font-semibold">All-Inclusive Service:</strong> All commercial cleaning equipment, HEPA filtration vacuums, and eco-friendly chemicals are provided by Spotless.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-teal text-sm leading-none">•</span>
                  <span>
                    <strong className="text-ink font-semibold">Pricing Note:</strong> Quotes are calculated on standard residential condition. Excessively soiled or post-build debris may incur additional charges confirmed prior to cleaning.
                  </span>
                </li>
              </ul>
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between border-t border-teal/10 pt-4 text-[12px] text-muted">
              <span>Spotless Cleaning Melbourne · ABN Registered</span>
              <span className="font-medium text-teal">
                Call {PHONE_DISPLAY} to confirm booking
              </span>
            </div>
          </div>
        </div>

        {/* Modal Bottom Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-teal/10 bg-sand/50 px-4 sm:px-6 py-3 print:hidden">
          <p className="ff-geist text-[12px] text-muted">
            Download directly as high-res PNG image or print to PDF.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="ff-geist rounded-full border border-teal/20 bg-white px-4 py-1.5 text-[13px] text-ink transition-colors hover:bg-sand cursor-pointer"
            >
              Back to Form
            </button>
            <button
              type="button"
              onClick={handleDownloadPng}
              disabled={isGeneratingPng}
              className="ff-geist-medium inline-flex items-center gap-1.5 rounded-full bg-teal px-5 py-1.5 text-[13px] text-white shadow-xs transition-colors hover:bg-ink cursor-pointer disabled:opacity-60"
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                <circle cx="8.5" cy="8.5" r="1.5" />
                <polyline points="21 15 16 10 5 21" />
              </svg>
              <span>{isGeneratingPng ? "Generating…" : "Download PNG"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
