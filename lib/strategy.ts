import type { CalculatedPosition, Position } from './types'
import type { StrategyConfig } from './strategy-config'

export type StrategyStatus = {
  kind: 'none' | 'missing' | 'step' | 'overdue' | 'alert' | 'stop' | 'trailing' | 'review' | 'expired' | 'bond'
  label: string
  step?: number
  fraction?: number
}

export function hasUsdReturn(position: CalculatedPosition): boolean {
  return position.market !== 'MERVAL' && position.purchasePriceUSD > 0 && position.currentPriceUSD > 0 && Number.isFinite(position.returnUSD)
}

export function updateTrailing(position: CalculatedPosition, config: StrategyConfig): Pick<Position, 'trailingActive' | 'maxPriceUSD'> {
  if (position.role !== 'satelite' || !hasUsdReturn(position)) return { trailingActive: position.trailingActive, maxPriceUSD: position.maxPriceUSD }
  const active = position.trailingActive || position.returnUSD >= config.sale1Return
  return { trailingActive: active, maxPriceUSD: active ? Math.max(position.maxPriceUSD ?? 0, position.currentPriceUSD) : position.maxPriceUSD }
}

export function getTrailingInfo(position: CalculatedPosition, config: StrategyConfig) {
  if (!position.trailingActive || !position.maxPriceUSD || !hasUsdReturn(position)) return null
  const exitPriceUSD = position.maxPriceUSD * (1 - config.trailingStop / 100)
  return { maxPriceUSD: position.maxPriceUSD, exitPriceUSD, distancePercent: exitPriceUSD > 0 ? (position.currentPriceUSD / exitPriceUSD - 1) * 100 : null, triggered: position.currentPriceUSD < exitPriceUSD }
}

export function getStrategyStatus(position: CalculatedPosition, config: StrategyConfig): StrategyStatus {
  if (position.totalQuantity <= 0) return { kind: 'none', label: 'Sin unidades' }
  if (position.market === 'BOND') {
    const bond = config.bonds[position.ticker]
    const price = position.currentPrice?.value ?? position.currentStockPriceUSD
    if (!(price > 0)) return { kind: 'missing', label: 'Falta precio manual' }
    if (bond?.invalidationPrice && price <= bond.invalidationPrice) return { kind: 'stop', label: 'Invalidación: revisar venta total' }
    const reached = bond?.priceTargets?.map((target, i) => ({ target, step: i + 1 })).filter(item => item.target && price >= item.target && !position.stepsDone.includes(item.step)) ?? []
    if (reached.length) return { kind: reached.length > 1 ? 'overdue' : 'step', label: `Objetivo ${reached[0].step}: vender 1/3`, step: reached[0].step, fraction: 100 / 3 }
    return { kind: 'none', label: bond?.priceTargets?.some(Boolean) || bond?.invalidationPrice ? 'En seguimiento' : 'Configurar objetivos del bono' }
  }
  if (position.role === 'bono') return { kind: 'missing', label: 'El bono requiere mercado BOND' }
  if (position.role === 'nucleo') return { kind: 'none', label: 'Sin acción' }
  if (!hasUsdReturn(position)) return { kind: 'missing', label: position.market === 'MERVAL' ? 'Sin rendimiento USD disponible' : position.purchasePriceUSD <= 0 ? 'Sin rendimiento USD (falta CCL)' : 'Sin rendimiento USD (falta precio)' }
  if (getTrailingInfo(position, config)?.triggered) return { kind: 'trailing', label: 'VENDER TODO (trailing)' }
  if (position.returnUSD <= config.hardStop) return { kind: 'stop', label: 'VENDER TODO' }
  if (position.returnUSD <= config.stopAlert) return { kind: 'alert', label: 'Alerta stop' }
  const steps = [
    { step: 1, threshold: config.sale1Return, fraction: config.sale1Fraction },
    { step: 2, threshold: config.sale2Return, fraction: config.sale2Fraction },
    { step: 3, threshold: config.sale3Return, fraction: config.sale3Fraction },
    { step: 4, threshold: config.sale4Return, fraction: config.sale4Fraction },
  ].filter(step => position.returnUSD >= step.threshold && !position.stepsDone.includes(step.step))
  if (steps.length) {
    const step = steps[0]
    return { kind: steps.length > 1 ? 'overdue' : 'step', label: steps.length > 1 ? 'Escalón atrasado' : `Vender ${step.fraction}% (escalón ${step.step})`, step: step.step, fraction: step.fraction }
  }
  if (position.daysHeld > config.expiredDays) return { kind: 'expired', label: 'Vencida: vender o escribir tesis nueva' }
  if (position.daysHeld > config.reviewDays && position.returnUSD < config.reviewReturn) return { kind: 'review', label: `Revisar: más de ${Math.round(config.reviewDays / (365.25 / 12))} meses sin avance` }
  return { kind: 'none', label: 'Sin acción' }
}

export function calculateSale(position: CalculatedPosition, status: StrategyStatus, cclRate: number) {
  if (!hasUsdReturn(position) || !(cclRate > 0)) return null
  const isFullSale = status.kind === 'stop' || status.kind === 'trailing'
  if (!isFullSale && !status.step) return null
  const originalUnits = position.totalQuantity + position.unitsSold
  const theoreticalUnits = isFullSale ? position.totalQuantity : position.market === 'BOND' && status.step === 3 ? position.totalQuantity : (status.step === 4 ? position.totalQuantity : originalUnits) * (status.fraction ?? 0) / 100
  const units = Math.max(0, Math.min(position.totalQuantity, Math.round(theoreticalUnits)))
  const proceedsUSD = units * position.currentPriceUSD
  const costUSD = units * position.purchasePriceUSD
  return { originalUnits, theoreticalUnits, units, roundingDifference: units - theoreticalUnits, proceedsUSD, proceedsARS: proceedsUSD * cclRate, capitalRecoveredUSD: costUSD, gainUSD: proceedsUSD - costUSD, lossUSD: Math.max(0, costUSD - proceedsUSD), remainingUnits: position.totalQuantity - units }
}

export function calculatePortfolioWeight(position: CalculatedPosition, portfolioValue: number): number | null {
  return portfolioValue > 0 ? position.currentValue / portfolioValue * 100 : null
}
