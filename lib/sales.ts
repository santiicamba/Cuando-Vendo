import type { Position, Purchase } from './types'

export type SaleRule = 'escalon1' | 'escalon2' | 'escalon3' | 'escalon4' | 'trailing' | 'stop' | 'tope' | 'tesis' | 'otra'
export const SALE_RULES: Record<SaleRule, string> = { escalon1: 'Escalón 1', escalon2: 'Escalón 2', escalon3: 'Escalón 3', escalon4: 'Escalón 4', trailing: 'Trailing', stop: 'Stop', tope: 'Tope de peso', tesis: 'Tesis rota', otra: 'Otra' }
export interface Sale {
  id: string
  positionId: string
  ticker: string
  date: string
  units: number
  priceARS: number
  ccl: number
  rule: SaleRule
  transferred: boolean
  manualCostUSD?: number
  capitalRecoveredUSD: number
  gainUSD: number
  createdAt: string
}
export type SaleInput = Pick<Sale, 'date' | 'units' | 'priceARS' | 'ccl' | 'rule' | 'transferred' | 'manualCostUSD'>
export const SALES_KEY = 'cedear-sales'

export const SALES_CORRUPTED_MESSAGE = 'El historial de ventas está dañado y no se modificó. Restaurá un respaldo desde Ajustes'

function readSales(): { sales: Sale[]; corrupted: boolean } {
  if (typeof window === 'undefined') return { sales: [], corrupted: false }
  try {
    const raw = localStorage.getItem(SALES_KEY)
    if (raw === null) return { sales: [], corrupted: false }
    const data: unknown = JSON.parse(raw)
    if (!Array.isArray(data) || !data.every(isValidSale)) return { sales: [], corrupted: true }
    return { sales: data, corrupted: false }
  } catch {
    return { sales: [], corrupted: true }
  }
}

export function getSales(): Sale[] {
  return readSales().sales
}

export function isSalesCorrupted(): boolean {
  return readSales().corrupted
}

export function isValidSale(value: unknown): value is Sale {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const s = value as Sale
  return typeof s.id === 'string' && typeof s.positionId === 'string' && typeof s.ticker === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.date) && Number.isSafeInteger(s.units) && s.units > 0 && Number.isFinite(s.priceARS) && s.priceARS > 0 && Number.isFinite(s.ccl) && s.ccl > 0 && Object.hasOwn(SALE_RULES, s.rule) && typeof s.transferred === 'boolean' && Number.isFinite(s.capitalRecoveredUSD) && Number.isFinite(s.gainUSD) && typeof s.createdAt === 'string' && (s.manualCostUSD === undefined || Number.isFinite(s.manualCostUSD) && s.manualCostUSD > 0)
}

export function replaySales(position: Position, sales: Sale[]) {
  type Event = { date: string; order: string; purchase?: Purchase; sale?: Sale }
  const events: Event[] = [
    ...position.purchases.map(purchase => ({ date: purchase.date.slice(0, 10), order: '0' + purchase.id, purchase })),
    ...sales.filter(sale => sale.positionId === position.id).map(sale => ({ date: sale.date, order: '1' + sale.createdAt + sale.id, sale })),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.order.localeCompare(b.order))
  let units = 0, costARS = 0, costUSD = 0, costStock = 0, cclTotal = 0
  let unknownUSD = false
  const updated: Sale[] = []
  for (const event of events) {
    if (event.purchase) {
      const p = event.purchase
      units += p.quantity
      costARS += p.quantity * p.priceARS
      costStock += p.quantity * p.stockPriceUSD
      cclTotal += p.quantity * (p.cclAtPurchase || 0)
      if (p.cclAtPurchase > 0 && position.market !== 'MERVAL') costUSD += p.quantity * p.priceARS / p.cclAtPurchase
      else unknownUSD = true
    } else if (event.sale) {
      const sale = event.sale
      if (!isValidSale(sale)) throw new Error('Los datos de la venta no son válidos.')
      if (sale.units > units) throw new Error(`No hay suficientes unidades disponibles el ${sale.date}; revisá las fechas y cantidades.`)
      const averageUSD = unknownUSD ? sale.manualCostUSD : costUSD / units
      if (!averageUSD || !Number.isFinite(averageUSD) || averageUSD <= 0) throw new Error('Falta el costo promedio USD de compra. Ingresalo para registrar la venta.')
      const recovered = sale.units * averageUSD
      updated.push({ ...sale, capitalRecoveredUSD: recovered, gainUSD: sale.units * sale.priceARS / sale.ccl - recovered })
      const remaining = (units - sale.units) / units
      costARS *= remaining; costUSD *= remaining; costStock *= remaining; cclTotal *= remaining
      units -= sale.units
      if (units === 0) { costARS = 0; costUSD = 0; costStock = 0; cclTotal = 0; unknownUSD = false }
    }
  }
  return { units, costARS, costUSD: unknownUSD ? 0 : costUSD, costStock, cclTotal, sales: updated }
}

export function saleStep(rule: SaleRule): number | null {
  return rule.startsWith('escalon') ? Number(rule.slice(-1)) : null
}

export function isTransferOverdue(sale: Sale, days: number): boolean {
  const date = Date.parse(`${sale.date}T00:00:00`)
  return sale.gainUSD > 0 && !sale.transferred && Number.isFinite(date) && Date.now() - date > days * 86400000
}
