'use client'

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { getStrategyStatus, calculateSale } from '@/lib/strategy'
import { isTransferOverdue, type Sale } from '@/lib/sales'
import type { StrategyConfig } from '@/lib/strategy-config'
import { formatUSD, type CalculatedPosition } from '@/lib/types'

export function excessUnits(position: CalculatedPosition, total: number, limit: number): number {
  if (!(total > 0) || !(position.theoreticalPrice > 0) || position.currentValue / total * 100 <= limit) return 0
  if (limit >= 100) return 0
  return Math.min(position.totalQuantity, Math.max(0, Math.ceil((position.currentValue - total * limit / 100) / (position.theoreticalPrice * (1 - limit / 100)) - 1e-10)))
}

export function PendingActions({ positions, sales, config, ccl }: { positions: CalculatedPosition[]; sales: Sale[]; config: StrategyConfig; ccl: number }) {
  const total = positions.reduce((sum, p) => sum + p.currentValue, 0)
  const actions: { priority: number; key: string; text: string }[] = []
  positions.forEach(p => {
    const status = getStrategyStatus(p, config)
    const estimate = calculateSale(p, status, ccl)
    if (status.kind === 'trailing') actions.push({ priority: 0, key: `${p.id}-trailing`, text: `${p.ticker}: VENDER TODO por trailing (${p.totalQuantity} unidades).` })
    else if (status.kind === 'stop') actions.push({ priority: 1, key: `${p.id}-stop`, text: `${p.ticker}: stop activado; vender ${p.totalQuantity} unidades.` })
    else if (status.kind === 'step' || status.kind === 'overdue') actions.push({ priority: 2, key: `${p.id}-step`, text: `${p.ticker}: vender escalón ${status.step}${estimate?.units ? ` · ${estimate.units} unidades` : ' · cantidad a revisar'}.` })
    const excess = excessUnits(p, total, config.positionLimit)
    if (excess) actions.push({ priority: 3, key: `${p.id}-weight`, text: `${p.ticker}: tope superado; vender ${excess} unidades para bajar al ${config.positionLimit}% o menos.` })
  })
  sales.filter(s => s.gainUSD > 0 && !s.transferred).forEach(s => actions.push({ priority: isTransferOverdue(s, config.transferDays) ? 3 : 4, key: s.id, text: `${s.ticker}: transferir ${formatUSD(s.gainUSD)} al núcleo${isTransferOverdue(s, config.transferDays) ? ' · vencida' : ''}.` }))
  actions.sort((a,b) => a.priority - b.priority)
  return <Card><CardHeader className="pb-3"><CardTitle>Acciones pendientes</CardTitle></CardHeader><CardContent>{actions.length ? <ul className="flex flex-col gap-2">{actions.map(a => <li key={a.key} className={a.priority <= 1 || a.text.includes('vencida') ? 'text-sm text-loss' : 'text-sm text-foreground'}>{a.text}</li>)}</ul> : <p className="text-sm text-muted-foreground">Nada para hacer hoy</p>}<p className="mt-3 text-sm text-muted-foreground">Revisá las cotizaciones y los cálculos antes de operar. El tope supone que el dinero vendido sale de la cartera medida; si vendés toda la cartera, su peso deja de estar definido.</p></CardContent></Card>
}

export function PortfolioControl({ positions, config }: { positions: CalculatedPosition[]; config: StrategyConfig }) {
  const total = positions.reduce((sum, p) => sum + p.currentValue, 0)
  const percent = (value: number) => total > 0 ? value / total * 100 : 0
  const themes = new Map<string, number>()
  positions.forEach(p => { const theme = p.theme.trim() || 'Sin tema'; themes.set(theme, (themes.get(theme) ?? 0) + p.currentValue) })
  const argentina = positions.filter(p => p.role === 'bono' || p.market === 'MERVAL' || p.theme.trim().toLocaleLowerCase('es').includes('argentina')).reduce((sum, p) => sum + p.currentValue, 0)
  const roles = (['nucleo', 'satelite', 'bono'] as const).map(role => ({ role, value: percent(positions.filter(p => p.role === role).reduce((sum,p) => sum + p.currentValue, 0)) }))
  const core = roles[0].value
  const purchases = positions.flatMap(p => p.purchases.map(purchase => ({ ticker: p.ticker, id: purchase.id, date: purchase.date.slice(0,10), weight: percent(purchase.quantity * purchase.priceARS) }))).filter(p => p.weight < 5 || p.weight > 8)
  return <details className="rounded-xl border border-border bg-card text-card-foreground"><summary className="cursor-pointer p-5 font-semibold">Control de cartera</summary><div className="flex flex-col gap-5 px-5 pb-5 text-sm">
    {total <= 0 ? <p className="text-muted-foreground">Cargá posiciones con precio actual para calcular la distribución.</p> : <>
      <section className="flex flex-col gap-2"><h3 className="font-semibold">Peso por tema</h3>{[...themes].map(([theme,value]) => <p key={theme} className={percent(value) > config.themeLimit ? 'text-loss' : 'text-foreground'}>{theme}: {percent(value).toFixed(2)}%{percent(value) > config.themeLimit ? ` · supera el tope de ${config.themeLimit}%` : ''}</p>)}</section>
      <section><h3 className="font-semibold">Exposición Argentina</h3><p className={percent(argentina) > config.argentinaLimit ? 'text-loss' : 'text-foreground'}>{percent(argentina).toFixed(2)}% · tope {config.argentinaLimit}%{percent(argentina) > config.argentinaLimit ? ' · tope superado' : ''}</p><p className="text-muted-foreground">Incluye bonos, acciones locales y posiciones con tema Argentina.</p></section>
      <section className="flex flex-col gap-2"><h3 className="font-semibold">Núcleo, satélite y bonos</h3>{roles.map(({role,value}) => <p key={role}>{role === 'nucleo' ? 'Núcleo' : role === 'satelite' ? 'Satélite' : 'Bonos'}: {value.toFixed(2)}%</p>)}{[12,24].map(months => { const target = months === 12 ? config.coreTarget12Months : config.coreTarget24Months; return <div key={months} className="flex flex-col gap-1"><div className="flex justify-between gap-2"><span>Núcleo · meta a {months} meses: {target}%</span><span>{core.toFixed(2)}%</span></div><progress className="w-full accent-primary" max={target || 100} value={Math.min(core, target || 100)} aria-label={`Avance del núcleo hacia la meta de ${months} meses`} /></div> })}</section>
      <section className="flex flex-col gap-2"><h3 className="font-semibold">Tamaño de compra orientativo</h3><p className="text-muted-foreground">Importe original de cada compra dividido por el valor actual de la cartera; no representa el peso al momento de comprar.</p>{purchases.length ? purchases.map(p => <p key={p.id}>{p.ticker} · {p.date}: {p.weight.toFixed(2)}% (fuera de 5–8%)</p>) : <p>Sin compras fuera del rango.</p>}</section>
    </>}</div></details>
}
