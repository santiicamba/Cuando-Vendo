import { replaySales, type Sale } from './sales'

// Individual purchase entry within a position
export interface Purchase {
  id: string
  date: string
  quantity: number
  priceARS: number
  cclAtPurchase: number
  stockPriceUSD: number
}

export interface InvestmentThesis {
  reason: string
  wrongIf: string
  invalidationUSD: number | null
  reviewDate: string
}

// Position with multiple purchases
export interface Position {
  thesis?: InvestmentThesis
  id: string
  ticker: string
  name: string
  ratio: number
  ratioOverridden: boolean
  market: string
  yahooSymbol?: string
  purchases: Purchase[]
  registeredSales?: Sale[]
  manualUnitsSold?: number
  manualStepsDone?: number[]
  role: 'satelite' | 'nucleo' | 'bono'
  theme: string
  unitsSold: number
  stepsDone: number[]
  trailingActive: boolean
  maxPriceUSD: number | null
  // Live market data (updated by refresh)
  currentStockPriceUSD: number
  currentPrice?: { value: number; currency: 'USD' | 'ARS' }
  priceUpdatedAt?: string | null
  previousCloseUSD: number | null
  priceFetchError: boolean
  // Optional personal targets (USD return %)
  targetGainUSD: number | null   // e.g. 20 means +20%
  stopLossUSD: number | null     // e.g. -10 means -10%
  createdAt: string
  updatedAt: string
}

export interface MarketData {
  cclRate: number
  lastUpdated: string
  lastPricesUpdated: string | null
}

// Calculated values derived from purchases and current market data
export interface CalculatedPosition extends Position {
  salesReplayError?: boolean
  // Weighted averages from purchases
  totalQuantity: number
  avgPurchasePriceARS: number
  avgCclAtPurchase: number
  avgStockPriceUSD: number
  totalInvested: number
  // Current values
  theoreticalPrice: number
  currentValue: number
  profitLoss: number
  priceDifference: number
  // Returns (using weighted averages as base)
  returnARS: number
  returnUSD: number
  cclEffect: number
  purchasePriceUSD: number
  currentPriceUSD: number
  // Daily change
  dailyChangeUSD: number | null
  dailyChangePercent: number | null
  dailyChangeARS: number | null
  // Duration
  firstPurchaseDate: string
  daysHeld: number
}

export function calculatePosition(position: Position, cclRate: number): CalculatedPosition {
  const purchases = position.purchases
  const isMerval = position.market === "MERVAL"
  const currentPrice = position.currentPrice?.value ?? position.currentStockPriceUSD
  
  // Calculate totals and weighted averages
  let salesReplayError = false
  let ledger: ReturnType<typeof replaySales>
  try {
    ledger = replaySales(position, position.registeredSales ?? [])
  } catch {
    salesReplayError = true
    ledger = replaySales(position, [])
  }
  const totalQuantity = ledger.units
  const totalInvested = ledger.costARS

  // Weighted averages of the units still held
  const avgPurchasePriceARS = totalQuantity > 0 ? totalInvested / totalQuantity : 0
  const avgCclAtPurchase = totalQuantity > 0 ? ledger.cclTotal / totalQuantity : 0
  const avgStockPriceUSD = totalQuantity > 0 ? ledger.costStock / totalQuantity : 0

  let theoreticalPrice: number
  let currentValue: number
  let profitLoss: number
  let priceDifference: number
  let returnARS: number
  let returnUSD: number
  let cclEffect: number
  let purchasePriceUSD: number
  let currentPriceUSD: number
  let dailyChangeUSD: number | null
  let dailyChangePercent: number | null
  let dailyChangeARS: number | null

  if (position.market === 'BOND') {
    theoreticalPrice = currentPrice / 100
    currentValue = theoreticalPrice * totalQuantity
    profitLoss = currentValue - totalInvested
    priceDifference = theoreticalPrice - avgPurchasePriceARS
    returnARS = avgPurchasePriceARS > 0 ? (theoreticalPrice / avgPurchasePriceARS - 1) * 100 : 0
    purchasePriceUSD = totalQuantity > 0 ? ledger.costUSD / totalQuantity : 0
    currentPriceUSD = cclRate > 0 ? theoreticalPrice / cclRate : 0
    returnUSD = purchasePriceUSD > 0 && currentPriceUSD > 0 ? (currentPriceUSD / purchasePriceUSD - 1) * 100 : 0
    const effectiveCCL = purchasePriceUSD > 0 ? avgPurchasePriceARS / purchasePriceUSD : 0
    cclEffect = effectiveCCL > 0 ? (cclRate / effectiveCCL - 1) * 100 : 0
    dailyChangeUSD = null
    dailyChangePercent = null
    dailyChangeARS = null
  } else if (isMerval) {
    // For Merval: prices are in ARS, no USD conversion, no CCL, no ratio
    theoreticalPrice = currentPrice  // price stored directly in ARS
    currentValue = theoreticalPrice * totalQuantity
    profitLoss = currentValue - totalInvested
    priceDifference = theoreticalPrice - avgPurchasePriceARS
    returnARS = avgPurchasePriceARS > 0 ? ((theoreticalPrice / avgPurchasePriceARS) - 1) * 100 : 0
    returnUSD = 0
    cclEffect = 0
    purchasePriceUSD = 0
    currentPriceUSD = 0
    dailyChangeUSD = null
    if (position.previousCloseUSD !== null && position.previousCloseUSD > 0) {
      const priceChangeARS = currentPrice - position.previousCloseUSD
      dailyChangePercent = (priceChangeARS / position.previousCloseUSD) * 100
      dailyChangeARS = priceChangeARS * totalQuantity
    } else {
      dailyChangePercent = null
      dailyChangeARS = null
    }
  } else {
    // For non-Merval (CEDEARs): existing logic
    // Theoretical Price (ARS) = (Current stock price in USD / Ratio) × CCL rate
    theoreticalPrice = (currentPrice / position.ratio) * cclRate
    
    // Current value ARS
    currentValue = theoreticalPrice * totalQuantity
    
    // P&L in ARS
    profitLoss = currentValue - totalInvested
    
    // Price difference per unit
    priceDifference = theoreticalPrice - avgPurchasePriceARS

    // 1. Return in ARS (total return including stock + exchange rate movement)
    returnARS = avgPurchasePriceARS > 0 
      ? ((theoreticalPrice / avgPurchasePriceARS) - 1) * 100 
      : 0
    
    // 2. Return in USD (pure stock performance, CCL-neutral)
    purchasePriceUSD = totalQuantity > 0 ? ledger.costUSD / totalQuantity : 0
    currentPriceUSD = currentPrice / position.ratio
    returnUSD = purchasePriceUSD > 0 
      ? ((currentPriceUSD / purchasePriceUSD) - 1) * 100 
      : 0
    
    // 3. CCL Effect
    const effectivePurchaseCCL = purchasePriceUSD > 0 ? avgPurchasePriceARS / purchasePriceUSD : 0
    cclEffect = effectivePurchaseCCL > 0
      ? ((cclRate / effectivePurchaseCCL) - 1) * 100
      : 0

    // Daily change
    dailyChangeUSD = null
    dailyChangePercent = null
    dailyChangeARS = null

    if (position.previousCloseUSD !== null) {
      dailyChangeUSD = currentPrice - position.previousCloseUSD
      dailyChangePercent = (dailyChangeUSD / position.previousCloseUSD) * 100
      dailyChangeARS = (dailyChangeUSD / position.ratio) * cclRate * totalQuantity
    }
  }

  // Days held (from first purchase)
  const sortedPurchases = [...purchases].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
  const firstPurchaseDate = sortedPurchases[0]?.date || position.createdAt
  const today = new Date()
  const daysHeld = Math.floor((today.getTime() - new Date(firstPurchaseDate).getTime()) / (1000 * 60 * 60 * 24))

  return {
    ...position,
    ...(salesReplayError ? { salesReplayError: true } : {}),
    totalQuantity,
    avgPurchasePriceARS,
    avgCclAtPurchase,
    avgStockPriceUSD,
    totalInvested,
    theoreticalPrice,
    currentValue,
    profitLoss,
    priceDifference,
    returnARS,
    returnUSD,
    cclEffect,
    purchasePriceUSD,
    currentPriceUSD,
    dailyChangeUSD,
    dailyChangePercent,
    dailyChangeARS,
    firstPurchaseDate,
    daysHeld,
  }
}

export interface PortfolioSummary {
  totalInvested: number
  totalCurrentValue: number
  overallReturnARS: number
  overallReturnUSD: number
  overallCclEffect: number
  bestPerformer: CalculatedPosition | null
  worstPerformer: CalculatedPosition | null
  dailyChangeARS: number | null
  dailyChangePercent: number | null
  hasCedears: boolean
  hasUsdReturn: boolean
}

export function calculatePortfolioSummary(positions: CalculatedPosition[]): PortfolioSummary {
  if (positions.length === 0) {
    return {
      totalInvested: 0,
      totalCurrentValue: 0,
      overallReturnARS: 0,
      overallReturnUSD: 0,
      overallCclEffect: 0,
      bestPerformer: null,
      worstPerformer: null,
      dailyChangeARS: null,
      dailyChangePercent: null,
      hasCedears: false,
      hasUsdReturn: false,
    }
  }
  
  const totalInvested = positions.reduce((sum, p) => sum + p.totalInvested, 0)
  const pricedPositions = positions.filter(p => p.market !== 'BOND' || (p.currentPrice?.value ?? 0) > 0)
  const pricedInvested = pricedPositions.reduce((sum, p) => sum + p.totalInvested, 0)
  const totalCurrentValue = pricedPositions.reduce((sum, p) => sum + p.currentValue, 0)
  
  // Check if any position is a CEDEAR (not MERVAL)
  const hasCedears = positions.some(p => p.market !== "MERVAL")
  
  // Only consider non-Merval positions for USD return and CCL effect
  const cedearPositions = pricedPositions.filter(p => p.market !== "MERVAL")
  const positionsWithUsdCost = cedearPositions.filter(p => p.purchasePriceUSD > 0 && p.totalQuantity > 0)
  const cedearInvested = positionsWithUsdCost.reduce((sum, p) => sum + p.totalInvested, 0)
  
  const overallReturnARS = pricedInvested > 0
    ? pricedPositions.reduce((sum, p) => sum + p.returnARS * p.totalInvested, 0) / pricedInvested
    : 0
  
  const totalUsdCost = positionsWithUsdCost.reduce((sum, p) => sum + p.purchasePriceUSD * p.totalQuantity, 0)
  const overallReturnUSD = totalUsdCost > 0
    ? positionsWithUsdCost.reduce((sum, p) => sum + p.returnUSD * p.purchasePriceUSD * p.totalQuantity, 0) / totalUsdCost
    : 0
  
  const overallCclEffect = cedearInvested > 0
    ? positionsWithUsdCost.reduce((sum, p) => sum + p.cclEffect * p.totalInvested, 0) / cedearInvested
    : 0

  const positionsWithDaily = positions.filter(p => p.dailyChangeARS !== null)
  const dailyChangeARS = positionsWithDaily.length > 0
    ? positionsWithDaily.reduce((sum, p) => sum + (p.dailyChangeARS ?? 0), 0)
    : null
  const dailyInvested = positionsWithDaily.reduce((sum, p) => sum + p.totalInvested, 0)
  const dailyChangePercent = positionsWithDaily.length > 0 && dailyInvested > 0
    ? positionsWithDaily.reduce((sum, p) => sum + (p.dailyChangePercent ?? 0) * p.totalInvested, 0) / dailyInvested
    : null

  const sorted = [...pricedPositions].sort((a, b) => b.returnARS - a.returnARS)
  const bestPerformer = sorted[0] || null
  const worstPerformer = sorted[sorted.length - 1] || null
  
  return {
    totalInvested,
    totalCurrentValue,
    overallReturnARS,
    overallReturnUSD,
    overallCclEffect,
    bestPerformer,
    worstPerformer,
    dailyChangeARS,
    dailyChangePercent,
    hasCedears,
    hasUsdReturn: totalUsdCost > 0,
  }
}

export function formatARS(value: number): string {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)
}

export function formatUSD(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)
}

export function formatPercent(value: number): string {
  return `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`
}

export function isNYSEOpen(): boolean {
  const now = new Date()
  const day = now.getUTCDay()
  if (day === 0 || day === 6) return false
  const hours = now.getUTCHours()
  const minutes = now.getUTCMinutes()
  const totalMinutes = hours * 60 + minutes
  return totalMinutes >= 750 && totalMinutes < 1260
}
