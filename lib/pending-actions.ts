import { calculateSale, getStrategyStatus } from '@/lib/strategy'
import { isTransferOverdue, type Sale } from '@/lib/sales'
import type { StrategyConfig } from '@/lib/strategy-config'
import { formatUSD, type CalculatedPosition, type Position } from '@/lib/types'

export function hasThesis(position: Position) {
  const t = position.thesis
  return !!(t?.reason?.trim() && t.wrongIf?.trim() && t.invalidationUSD && t.reviewDate)
}

export function thesisInvalidationReached(position: CalculatedPosition, config: StrategyConfig): boolean {
  const invalidation = position.market === 'BOND' ? config.bonds[position.ticker]?.invalidationUSD : position.thesis?.invalidationUSD
  const price = position.market === 'BOND' ? position.currentPriceUSD * 100 : position.currentPriceUSD
  return !!(invalidation && price > 0 && price <= invalidation)
}

export function excessUnits(position: CalculatedPosition, total: number, limit: number): number {
  if (position.role === 'nucleo') return 0
  if (!(total > 0) || !(position.theoreticalPrice > 0) || position.currentValue / total * 100 <= limit || limit >= 100) return 0
  return Math.min(position.totalQuantity, Math.max(0, Math.ceil((position.currentValue - total * limit / 100) / (position.theoreticalPrice * (1 - limit / 100)) - 1e-10)))
}

export type PendingAction = { priority: number; key: string; text: string; notify: boolean }
export function getPendingActions(positions: CalculatedPosition[], sales: Sale[], config: StrategyConfig, ccl: number): PendingAction[] {
  const total = positions.reduce((sum, p) => sum + p.currentValue, 0)
  const actions: PendingAction[] = []
  const today = new Date().toLocaleDateString('en-CA')
  const bondValue = positions.filter(p => p.market === 'BOND').reduce((sum, p) => sum + p.currentValue, 0)
  if (total > 0 && bondValue / total * 100 > config.bondLimit) actions.push({ priority: 3, key: 'bond-limit', text: `Bonos: ${(bondValue / total * 100).toFixed(2)}% de la cartera; supera el tope de ${config.bondLimit}%.`, notify: true })
  for (const p of positions) {
    if (p.totalQuantity <= 0) continue
    if (p.market === 'BOND' && !(p.currentPrice?.value && p.currentPrice.value > 0)) actions.push({ priority: 3, key: `${p.id}-missing-price`, text: `${p.ticker}: cargá el precio actual del bono; no está incluido en el valor de cartera.`, notify: false })
    const status = getStrategyStatus(p, config)
    const estimate = calculateSale(p, status, ccl)
    if (status.kind === 'trailing') actions.push({ priority: 0, key: `${p.id}-trailing`, text: `${p.ticker}: VENDER TODO por trailing (${p.totalQuantity} unidades).`, notify: true })
    else if (status.kind === 'stop') actions.push({ priority: 1, key: `${p.id}-stop`, text: `${p.ticker}: stop activado; vender ${p.totalQuantity} unidades.`, notify: true })
    else if (status.kind === 'step' || status.kind === 'overdue') actions.push({ priority: 2, key: `${p.id}-step-${status.step}`, text: `${p.ticker}: vender escalón ${status.step}${estimate?.units ? ` · ${estimate.units} unidades` : ' · cantidad a revisar'}.`, notify: true })
    const excess = excessUnits(p, total, config.positionLimit)
    if (excess) actions.push({ priority: 3, key: `${p.id}-weight`, text: `${p.ticker}: tope superado; vender ${excess} unidades para bajar al ${config.positionLimit}% o menos.`, notify: true })
    if (!hasThesis(p)) actions.push({ priority: 4, key: `${p.id}-missing-thesis`, text: `${p.ticker}: sin tesis completa.`, notify: false })
    if (p.thesis?.reviewDate && p.thesis.reviewDate <= today) actions.push({ priority: 3, key: `${p.id}-thesis-${p.thesis.reviewDate}`, text: `${p.ticker}: tesis vencida; revisar desde ${p.thesis.reviewDate}.`, notify: true })
    if (thesisInvalidationReached(p, config)) actions.push({ priority: 1, key: `${p.id}-thesis-stop`, text: `${p.ticker}: precio de invalidación de tesis alcanzado.`, notify: true })
  }
  sales.filter(s => s.gainUSD > 0 && !s.transferred).forEach(s => actions.push({ priority: isTransferOverdue(s, config.transferDays) ? 3 : 4, key: `${s.id}-transfer`, text: `${s.ticker}: transferir ${formatUSD(s.gainUSD)} al núcleo${isTransferOverdue(s, config.transferDays) ? ' · vencida' : ''}.`, notify: true }))
  return actions.sort((a, b) => a.priority - b.priority)
}
