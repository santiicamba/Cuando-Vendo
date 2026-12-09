export interface BondStrategy {
  priceTargets: [number | null, number | null, number | null]
  invalidationPrice: number | null
  priceTargetsUSD?: [number | null, number | null, number | null]
  invalidationUSD?: number | null
}

export interface StrategyConfig {
  sale1Return: number
  sale2Return: number
  sale3Return: number
  sale4Return: number
  sale1Fraction: number
  sale2Fraction: number
  sale3Fraction: number
  sale4Fraction: number
  trailingStop: number
  stopAlert: number
  hardStop: number
  reviewDays: number
  reviewReturn: number
  expiredDays: number
  positionLimit: number
  themeLimit: number
  argentinaLimit: number
  bondLimit: number
  transferDays: number
  coreTarget12Months: number
  coreTarget24Months: number
  coreStartingPercent: number
  coreStartDate: string
  bonds: Record<string, BondStrategy>
}

export const STRATEGY_KEY = 'cedear-strategy'

export const DEFAULT_STRATEGY: StrategyConfig = {
  sale1Return: 30, sale2Return: 60, sale3Return: 100, sale4Return: 300,
  sale1Fraction: 20, sale2Fraction: 20, sale3Fraction: 20, sale4Fraction: 25,
  trailingStop: 25, stopAlert: -20, hardStop: -25,
  reviewDays: 365, reviewReturn: 10, expiredDays: 540,
  positionLimit: 15, themeLimit: 30, argentinaLimit: 20, bondLimit: 15,
  transferDays: 5, coreTarget12Months: 35, coreTarget24Months: 45,
  coreStartingPercent: 24, coreStartDate: '', bonds: {},
}

export function getStrategyConfig(): StrategyConfig {
  if (typeof window === 'undefined') return { ...DEFAULT_STRATEGY, bonds: {} }
  try {
    const stored = localStorage.getItem(STRATEGY_KEY)
    if (!stored) return { ...DEFAULT_STRATEGY, bonds: {} }
    const parsed: unknown = JSON.parse(stored)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { ...DEFAULT_STRATEGY, bonds: {} }
    const data = parsed as Partial<StrategyConfig>
    const result = { ...DEFAULT_STRATEGY, bonds: {} } as StrategyConfig
    for (const key of Object.keys(DEFAULT_STRATEGY) as (keyof StrategyConfig)[]) {
      if (typeof DEFAULT_STRATEGY[key] === 'number' && typeof data[key] === 'number' && Number.isFinite(data[key])) {
        ;(result as unknown as Record<string, unknown>)[key] = data[key]
      }
    }
    if (typeof data.coreStartDate === 'string') result.coreStartDate = data.coreStartDate
    if (data.bonds && typeof data.bonds === 'object' && !Array.isArray(data.bonds)) result.bonds = data.bonds
    return result
  } catch {
    return { ...DEFAULT_STRATEGY, bonds: {} }
  }
}

export function saveStrategyConfig(config: StrategyConfig): void {
  if (typeof window === 'undefined') return
  localStorage.setItem(STRATEGY_KEY, JSON.stringify(config))
  window.dispatchEvent(new Event('strategy-config-changed'))
}
