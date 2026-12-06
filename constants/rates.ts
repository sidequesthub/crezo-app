/**
 * Collab rate calculator: a starting point for what to quote a brand, not a
 * price list. Everything here is an estimate from typical Indian creator rates
 * and is always shown as a low to high range, labelled as an estimate.
 *
 * The model is views-based: a rupee rate per 1,000 average views for each
 * format, scaled by niche (finance and tech pay more per view than comedy),
 * then by paid usage rights and exclusivity. Followers only matter when the
 * creator hasn't entered average views.
 *
 * Tune the numbers here; nothing else hardcodes a rate.
 */

export type RateNetwork = 'instagram' | 'youtube';

export interface RateFormat {
  id: string;
  network: RateNetwork;
  /** Used as the rate card row label and the chip text. */
  label: string;
  short: string;
  /** ₹ per 1,000 views, low and high. */
  perThousand: [number, number];
  /** This format's views as a share of the creator's average views. */
  viewShare: number;
}

export const RATE_FORMATS: RateFormat[] = [
  { id: 'ig_reel', network: 'instagram', label: 'Instagram Reel', short: 'Reel', perThousand: [250, 600], viewShare: 1 },
  { id: 'ig_story', network: 'instagram', label: 'Instagram Story', short: 'Story', perThousand: [200, 450], viewShare: 0.3 },
  { id: 'ig_post', network: 'instagram', label: 'Instagram Post', short: 'Post', perThousand: [250, 550], viewShare: 0.5 },
  { id: 'yt_video', network: 'youtube', label: 'YouTube video', short: 'Video', perThousand: [1000, 2500], viewShare: 1 },
  { id: 'yt_integration', network: 'youtube', label: 'YouTube integration', short: 'Integration', perThousand: [500, 1200], viewShare: 1 },
  { id: 'yt_short', network: 'youtube', label: 'YouTube Short', short: 'Short', perThousand: [150, 350], viewShare: 1 },
];

/**
 * When only followers are known: typical average views as a share of
 * followers. Deliberately conservative, since views are what brands pay for.
 */
export const VIEWS_PER_FOLLOWER: Record<RateNetwork, number> = {
  instagram: 0.2,
  youtube: 0.1,
};

export interface RateNiche {
  id: string;
  label: string;
  multiplier: number;
  /** Lowercase fragments matched against the creator's free-text niche. */
  keywords: string[];
}

export const RATE_NICHES: RateNiche[] = [
  { id: 'finance', label: 'Finance', multiplier: 1.4, keywords: ['financ', 'money', 'invest', 'stock', 'crypto', 'trading', 'tax'] },
  { id: 'tech', label: 'Tech', multiplier: 1.3, keywords: ['tech', 'gadget', 'phone', 'software', 'coding', 'ai '] },
  { id: 'education', label: 'Education', multiplier: 1.2, keywords: ['educat', 'study', 'exam', 'career', 'learn', 'upsc'] },
  { id: 'beauty', label: 'Beauty', multiplier: 1.15, keywords: ['beauty', 'skin', 'makeup', 'hair', 'grooming'] },
  { id: 'fashion', label: 'Fashion', multiplier: 1.1, keywords: ['fashion', 'style', 'outfit', 'cloth', 'saree'] },
  { id: 'fitness', label: 'Fitness', multiplier: 1.1, keywords: ['fitness', 'gym', 'workout', 'health', 'yoga', 'nutrition'] },
  { id: 'parenting', label: 'Parenting', multiplier: 1.1, keywords: ['parent', 'mom', 'mum', 'dad', 'baby', 'kids'] },
  { id: 'food', label: 'Food', multiplier: 1, keywords: ['food', 'cook', 'recipe', 'chef', 'restaurant'] },
  { id: 'travel', label: 'Travel', multiplier: 1, keywords: ['travel', 'trip'] },
  { id: 'lifestyle', label: 'Lifestyle', multiplier: 1, keywords: ['lifestyle', 'vlog', 'daily'] },
  { id: 'gaming', label: 'Gaming', multiplier: 0.9, keywords: ['gaming', 'game', 'esport'] },
  { id: 'comedy', label: 'Comedy', multiplier: 0.85, keywords: ['comedy', 'entertain', 'meme', 'skit', 'funny'] },
];

export interface RateOption {
  id: string;
  label: string;
  /** Added to the price: 0.3 means 30% more. */
  uplift: number;
}

export const USAGE_OPTIONS: RateOption[] = [
  { id: 'organic', label: 'Organic only', uplift: 0 },
  { id: 'ads_30', label: 'Ads, 30 days', uplift: 0.3 },
  { id: 'ads_90', label: 'Ads, 90 days', uplift: 0.6 },
  { id: 'buyout', label: 'Full buyout', uplift: 1 },
];

export const EXCLUSIVITY_OPTIONS: RateOption[] = [
  { id: 'none', label: 'None', uplift: 0 },
  { id: 'ex_30', label: '30 days', uplift: 0.15 },
  { id: 'ex_90', label: '90 days', uplift: 0.3 },
];

/** No quote goes below this, however small the audience. */
export const MIN_RATE = 1000;

// ------------------------------------------------------------------ helpers

/** "128K", "1.2L", "2M", "45,000" -> a number; 0 when it can't be read. */
export function parseCount(raw: string | null | undefined): number {
  if (!raw) return 0;
  const m = raw.replace(/,/g, '').trim().toLowerCase().match(/^([\d.]+)\s*(k|l|lakh|lac|m|mn|cr|crore)?\b/);
  if (!m) return 0;
  const n = Number(m[1]);
  if (!Number.isFinite(n)) return 0;
  const unit = m[2] ?? '';
  const scale =
    unit === 'k' ? 1e3
      : unit === 'l' || unit === 'lakh' || unit === 'lac' ? 1e5
      : unit === 'm' || unit === 'mn' ? 1e6
      : unit === 'cr' || unit === 'crore' ? 1e7
      : 1;
  return Math.round(n * scale);
}

/** Best guess at a niche from the creator's own words; Lifestyle if none match. */
export function guessNiche(text: string | null | undefined): RateNiche {
  const t = ` ${(text ?? '').toLowerCase()} `;
  return (
    RATE_NICHES.find((n) => n.keywords.some((k) => t.includes(k))) ??
    RATE_NICHES.find((n) => n.id === 'lifestyle')!
  );
}

/** Rounds to a figure a person would quote: 500s, then 1,000s, then 5,000s. */
export function roundQuote(n: number): number {
  const step = n < 10_000 ? 500 : n < 100_000 ? 1000 : 5000;
  return Math.max(step, Math.round(n / step) * step);
}

export interface RateInput {
  formatId: string;
  avgViews: number;
  followers: number;
  nicheId: string;
  usageId: string;
  exclusivityId: string;
}

export interface RateEstimate {
  low: number;
  high: number;
  /** A single figure to copy in: the middle of the range. */
  suggested: number;
  /** The views the estimate was based on, and whether they were derived. */
  views: number;
  viewsFromFollowers: boolean;
}

/** null when there is nothing to base an estimate on. */
export function estimateRate(input: RateInput): RateEstimate | null {
  const format = RATE_FORMATS.find((f) => f.id === input.formatId);
  if (!format) return null;

  const viewsFromFollowers = input.avgViews <= 0;
  const baseViews = viewsFromFollowers
    ? input.followers * VIEWS_PER_FOLLOWER[format.network]
    : input.avgViews;
  if (baseViews <= 0) return null;

  const views = baseViews * format.viewShare;
  const niche = RATE_NICHES.find((n) => n.id === input.nicheId)?.multiplier ?? 1;
  const usage = USAGE_OPTIONS.find((o) => o.id === input.usageId)?.uplift ?? 0;
  const exclusivity = EXCLUSIVITY_OPTIONS.find((o) => o.id === input.exclusivityId)?.uplift ?? 0;
  const factor = niche * (1 + usage + exclusivity);

  const [lo, hi] = format.perThousand;
  const low = roundQuote(Math.max(MIN_RATE, (views / 1000) * lo * factor));
  // At the floor both ends round to the same figure; keep it a real range.
  const high = Math.max(roundQuote(low * 1.5), roundQuote((views / 1000) * hi * factor));
  return {
    low,
    high,
    suggested: roundQuote((low + high) / 2),
    views: Math.round(views),
    viewsFromFollowers,
  };
}
