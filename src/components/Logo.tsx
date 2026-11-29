import { assets } from "../data/content"

const sizes = {
  default: "[--s:0.64] min-[360px]:[--s:0.72] md:[--s:0.86] 2xl:[--s:1]",
  compact: "[--s:0.52] min-[360px]:[--s:0.6] md:[--s:0.7]",
  sheet: "[--s:0.78] sm:[--s:0.86]",
}

/** Hero lockup: wordmark SVG, "exit cleaning" caption and flanking rules, scaled as one unit. */
export default function Logo({
  size = "default",
  variant = "light",
  asLink = true,
}: {
  size?: keyof typeof sizes
  variant?: "light" | "dark"
  asLink?: boolean
}) {
  const isDark = variant === "dark"
  const wordmark = isDark ? assets.logoWordmarkDark : assets.logoWordmark
  const rule = isDark ? assets.logoRuleTeal : assets.logoRule
  const captionColor = isDark ? "text-ink" : "text-white"

  const content = (
    <span className="absolute left-0 top-0 h-[62.914px] w-[185.88px] origin-top-left scale-(--s)">
      <img
        src={wordmark}
        alt="Spotless"
        width={185.881}
        height={42.1083}
        className="absolute left-0 top-0 block h-[42.108px] w-[185.88px] max-w-none"
      />
      <span
        className={`ff-geist absolute left-[39.17px] top-[38.88px] whitespace-nowrap text-[18.494px] leading-[normal] ${captionColor}`}
      >
        exit cleaning
      </span>
      <img
        src={rule}
        alt=""
        width={36.5018}
        height={2.3741}
        className="absolute left-0 top-[49.57px] block h-[2.374px] w-[36.502px] max-w-none rotate-180"
      />
      <img
        src={rule}
        alt=""
        width={36.5018}
        height={2.3741}
        className="absolute left-[149.27px] top-[49.57px] block h-[2.374px] w-[36.502px] max-w-none rotate-180"
      />
    </span>
  )

  const containerClasses = `relative block shrink-0 h-[calc(62.914px*var(--s))] w-[calc(185.88px*var(--s))] ${sizes[size]}`

  if (!asLink) {
    return (
      <div aria-label="Spotless Cleaning logo" className={containerClasses}>
        {content}
      </div>
    )
  }

  return (
    <a
      href="#top"
      aria-label="Spotless Cleaning home"
      className={containerClasses}
    >
      {content}
    </a>
  )
}
