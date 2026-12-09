import { Position, Purchase, MarketData } from './types'
import { getSales, isSalesCorrupted, isValidSale, replaySales, saleStep, SALES_CORRUPTED_MESSAGE, SALES_KEY, type Sale, type SaleInput } from './sales'

const POSITIONS_KEY = 'cedear-positions'
const MARKET_DATA_KEY = 'cedear-market-data'

// Old position format for migration
interface LegacyPosition {
  id: string
  ticker: string
  name: string
  ratio: number
  ratioOverridden: boolean
  market: string
  purchaseDate: string
  purchasePrice: number
  cclAtPurchase: number
  quantity: number
  stockPriceUSD: number
  previousCloseUSD?: number | null
  priceFetchError?: boolean
  createdAt: string
  updatedAt: string
}

function isLegacyPosition(p: unknown): p is LegacyPosition {
  return (
    typeof p === 'object' &&
    p !== null &&
    'purchaseDate' in p &&
    'purchasePrice' in p &&
    !('purchases' in p)
  )
}

function migratePosition(legacy: LegacyPosition): Position {
  const purchase: Purchase = {
    id: crypto.randomUUID(),
    date: legacy.purchaseDate,
    quantity: legacy.quantity,
    priceARS: legacy.purchasePrice,
    cclAtPurchase: legacy.cclAtPurchase,
    stockPriceUSD: legacy.stockPriceUSD,
  }

  return {
    id: legacy.id,
    ticker: legacy.ticker,
    name: legacy.name,
    ratio: legacy.ratio,
    ratioOverridden: legacy.ratioOverridden,
    market: legacy.market,
    purchases: [purchase],
    role: 'satelite', theme: '', unitsSold: 0, stepsDone: [], trailingActive: false, maxPriceUSD: null,
    currentStockPriceUSD: legacy.stockPriceUSD,
    currentPrice: { value: legacy.stockPriceUSD, currency: legacy.market === 'MERVAL' ? 'ARS' : 'USD' },
    priceUpdatedAt: null,
    previousCloseUSD: legacy.previousCloseUSD ?? null,
    priceFetchError: legacy.priceFetchError ?? false,
    targetGainUSD: null,
    stopLossUSD: null,
    createdAt: legacy.createdAt,
    updatedAt: legacy.updatedAt,
  }
}

export function getPositions(): Position[] {
  if (typeof window === 'undefined') return []
  const stored = localStorage.getItem(POSITIONS_KEY)
  if (!stored) return []

  const parsed: unknown[] = JSON.parse(stored)
  let needsSave = false

  const sales = getSales()
  const positions: Position[] = parsed.map((p) => {
    if (isLegacyPosition(p)) {
      needsSave = true
      return migratePosition(p)
    }
    // Ensure new fields exist (including optional target fields)
    const pos = p as Position
    if (!pos.currentPrice || pos.priceUpdatedAt === undefined || pos.role === undefined || pos.theme === undefined || pos.unitsSold === undefined || pos.stepsDone === undefined || pos.trailingActive === undefined || pos.maxPriceUSD === undefined) needsSave = true
    return {
      ...pos,
      registeredSales: sales.filter(sale => sale.positionId === pos.id),
      role: pos.role ?? 'satelite',
      theme: pos.theme ?? '',
      unitsSold: pos.unitsSold ?? 0,
      stepsDone: pos.stepsDone ?? [],
      trailingActive: pos.trailingActive ?? false,
      maxPriceUSD: pos.maxPriceUSD ?? null,
      targetGainUSD: pos.targetGainUSD ?? null,
      stopLossUSD: pos.stopLossUSD ?? null,
      currentStockPriceUSD: pos.currentStockPriceUSD ?? 0,
      currentPrice: pos.currentPrice ?? { value: pos.currentStockPriceUSD ?? 0, currency: pos.market === 'MERVAL' || pos.market === 'BOND' ? 'ARS' : 'USD' },
      priceUpdatedAt: pos.priceUpdatedAt ?? null,
      previousCloseUSD: pos.previousCloseUSD ?? null,
      priceFetchError: pos.priceFetchError ?? false,
      purchases: pos.purchases ?? [],
    }
  })

  // Auto-save migrated data
  if (needsSave) {
    savePositions(positions)
  }

  return positions
}

export function savePositions(positions: Position[]): void {
  if (typeof window === 'undefined') return
  localStorage.setItem(POSITIONS_KEY, JSON.stringify(positions.map(({ registeredSales, ...position }) => position)))
}

export function addPosition(data: {
  ticker: string
  name: string
  ratio: number
  ratioOverridden: boolean
  market: string
  role?: Position['role']
  yahooSymbol?: string
  purchase: Omit<Purchase, 'id'>
}): Position {
  const positions = getPositions()
  
  // Check if position for this ticker already exists
  const existing = positions.find(p => p.ticker === data.ticker)
  if (existing) {
    if (getSales().some(s => s.positionId === existing.id && s.date >= data.purchase.date.slice(0, 10))) throw new Error('La compra debe ser posterior a las ventas registradas de esta posición.')
    // Add purchase to existing position
    const newPurchase: Purchase = {
      ...data.purchase,
      id: crypto.randomUUID(),
    }
    existing.purchases.push(newPurchase)
    existing.updatedAt = new Date().toISOString()
    // Update ratio if changed
    if (data.ratioOverridden) {
      existing.ratio = data.ratio
      existing.ratioOverridden = true
    }
    savePositions(positions)
    return existing
  }

  // Create new position
  const newPosition: Position = {
    id: crypto.randomUUID(),
    ticker: data.ticker,
    name: data.name,
    ratio: data.ratio,
    ratioOverridden: data.ratioOverridden,
    market: data.market,
    yahooSymbol: data.yahooSymbol,
    role: data.market === 'BOND' ? 'bono' : data.role === 'nucleo' ? 'nucleo' : 'satelite', theme: '', unitsSold: 0, stepsDone: [], trailingActive: false, maxPriceUSD: null,
    purchases: [{
      ...data.purchase,
      id: crypto.randomUUID(),
    }],
    currentStockPriceUSD: data.market === 'BOND' ? 0 : data.purchase.stockPriceUSD,
    currentPrice: { value: data.market === 'BOND' ? 0 : data.purchase.stockPriceUSD, currency: data.market === 'MERVAL' || data.market === 'BOND' ? 'ARS' : 'USD' },
    priceUpdatedAt: null,
    previousCloseUSD: null,
    priceFetchError: false,
    targetGainUSD: null,
    stopLossUSD: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }
  positions.push(newPosition)
  savePositions(positions)
  return newPosition
}

export function addPurchaseToPosition(positionId: string, purchase: Omit<Purchase, 'id'>): Position | null {
  const positions = getPositions()
  const index = positions.findIndex(p => p.id === positionId)
  if (index === -1) return null

  if (getSales().some(s => s.positionId === positionId && s.date >= purchase.date.slice(0, 10))) throw new Error('La compra debe ser posterior a las ventas registradas de esta posición.')
  const newPurchase: Purchase = {
    ...purchase,
    id: crypto.randomUUID(),
  }
  positions[index].purchases.push(newPurchase)
  positions[index].updatedAt = new Date().toISOString()
  savePositions(positions)
  return positions[index]
}

export function updatePurchase(positionId: string, purchaseId: string, updates: Partial<Omit<Purchase, 'id'>>): Position | null {
  if (getSales().some(s => s.positionId === positionId)) throw new Error('Para modificar compras, primero eliminá las ventas registradas de esta posición.')
  const positions = getPositions()
  const posIndex = positions.findIndex(p => p.id === positionId)
  if (posIndex === -1) return null

  const purchaseIndex = positions[posIndex].purchases.findIndex(pu => pu.id === purchaseId)
  if (purchaseIndex === -1) return null

  positions[posIndex].purchases[purchaseIndex] = {
    ...positions[posIndex].purchases[purchaseIndex],
    ...updates,
  }
  positions[posIndex].updatedAt = new Date().toISOString()
  savePositions(positions)
  return positions[posIndex]
}

export function deletePurchase(positionId: string, purchaseId: string): { position: Position | null; positionDeleted: boolean } {
  if (getSales().some(s => s.positionId === positionId)) throw new Error('Para eliminar compras, primero eliminá las ventas registradas de esta posición.')
  const positions = getPositions()
  const posIndex = positions.findIndex(p => p.id === positionId)
  if (posIndex === -1) return { position: null, positionDeleted: false }

  const position = positions[posIndex]
  position.purchases = position.purchases.filter(pu => pu.id !== purchaseId)
  position.updatedAt = new Date().toISOString()

  // If no purchases left, delete the entire position
  if (position.purchases.length === 0) {
    positions.splice(posIndex, 1)
    savePositions(positions)
    return { position: null, positionDeleted: true }
  }

  savePositions(positions)
  return { position, positionDeleted: false }
}

export function updatePosition(id: string, updates: Partial<Omit<Position, 'id' | 'createdAt'>>): Position | null {
  const positions = getPositions()
  const index = positions.findIndex(p => p.id === id)
  if (index === -1) return null
  
  positions[index] = {
    ...positions[index],
    ...updates,
    updatedAt: new Date().toISOString(),
  }
  savePositions(positions)
  return positions[index]
}

export function deletePosition(id: string): boolean {
  if (getSales().some(s => s.positionId === id)) throw new Error('Para eliminar la posición, primero eliminá sus ventas desde el historial.')
  const positions = getPositions()
  const filtered = positions.filter(p => p.id !== id)
  if (filtered.length === positions.length) return false
  savePositions(filtered)
  return true
}

export function saveSale(positionId: string, input: SaleInput, saleId?: string): void {
  if (isSalesCorrupted()) throw new Error(SALES_CORRUPTED_MESSAGE)
  const positions = getPositions()
  const position = positions.find(p => p.id === positionId)
  if (!position) throw new Error('No se encontró la posición de esta venta.')
  const allSales = getSales()
  const existing = saleId ? allSales.find(s => s.id === saleId && s.positionId === positionId) : undefined
  if (saleId && !existing) throw new Error('No se encontró la venta.')
  const today = new Date().toLocaleDateString('en-CA')
  const sale: Sale = { ...input, id: existing?.id ?? crypto.randomUUID(), positionId, ticker: position.ticker, capitalRecoveredUSD: 0, gainUSD: 0, createdAt: existing?.createdAt ?? new Date().toISOString() }
  if (!isValidSale(sale) || sale.date > today || Number.isNaN(Date.parse(`${sale.date}T00:00:00`))) throw new Error('Revisá la fecha, cantidad, precio y CCL de la venta.')
  const next = [...allSales.filter(s => s.id !== sale.id), sale]
  persistSales(position, positions, allSales, next)
}

export function deleteSale(saleId: string): void {
  if (isSalesCorrupted()) throw new Error(SALES_CORRUPTED_MESSAGE)
  const allSales = getSales()
  const sale = allSales.find(s => s.id === saleId)
  if (!sale) throw new Error('No se encontró la venta.')
  const positions = getPositions()
  const position = positions.find(p => p.id === sale.positionId)
  if (!position) throw new Error('No se encontró la posición de esta venta.')
  persistSales(position, positions, allSales, allSales.filter(s => s.id !== saleId))
}

function persistSales(position: Position, positions: Position[], oldSales: Sale[], nextSales: Sale[]) {
  const oldForPosition = oldSales.filter(s => s.positionId === position.id)
  const result = replaySales(position, nextSales)
  const manualUnits = position.manualUnitsSold ?? Math.max(0, position.unitsSold - oldForPosition.reduce((n, sale) => n + sale.units, 0))
  const manualSteps = position.manualStepsDone ?? position.stepsDone.filter(step => !oldForPosition.some(s => saleStep(s.rule) === step))
  const steps = result.sales.map(s => saleStep(s.rule)).filter((step): step is number => step !== null)
  const updated = positions.map(p => p.id !== position.id ? p : { ...p, manualUnitsSold: manualUnits, manualStepsDone: manualSteps, unitsSold: manualUnits + result.sales.reduce((n, sale) => n + sale.units, 0), stepsDone: [...new Set([...manualSteps, ...steps])].sort(), updatedAt: new Date().toISOString() })
  const previousPositions = localStorage.getItem(POSITIONS_KEY)
  const previousSales = localStorage.getItem(SALES_KEY)
  try {
    localStorage.setItem(SALES_KEY, JSON.stringify([...nextSales.filter(s => s.positionId !== position.id), ...result.sales]))
    savePositions(updated)
  } catch (error) {
    if (previousSales === null) localStorage.removeItem(SALES_KEY); else localStorage.setItem(SALES_KEY, previousSales)
    if (previousPositions === null) localStorage.removeItem(POSITIONS_KEY); else localStorage.setItem(POSITIONS_KEY, previousPositions)
    throw error
  }
  window.dispatchEvent(new Event('cedear-sales-changed'))
}

export function getMarketData(): MarketData {
  if (typeof window === 'undefined') {
    return { cclRate: 1200, lastUpdated: new Date().toISOString(), lastPricesUpdated: null }
  }
  const stored = localStorage.getItem(MARKET_DATA_KEY)
  if (!stored) return { cclRate: 1200, lastUpdated: new Date().toISOString(), lastPricesUpdated: null }
  const parsed = JSON.parse(stored)
  if (!('lastPricesUpdated' in parsed)) parsed.lastPricesUpdated = null
  return parsed
}

export function saveMarketData(data: MarketData): void {
  if (typeof window === 'undefined') return
  localStorage.setItem(MARKET_DATA_KEY, JSON.stringify(data))
}

export function updateCCLRate(rate: number): MarketData {
  const existing = getMarketData()
  const data: MarketData = {
    ...existing,
    cclRate: rate,
    lastUpdated: new Date().toISOString(),
  }
  saveMarketData(data)
  return data
}

export function updateLastPricesTimestamp(): MarketData {
  const existing = getMarketData()
  const data: MarketData = {
    ...existing,
    lastPricesUpdated: new Date().toISOString(),
  }
  saveMarketData(data)
  return data
}
