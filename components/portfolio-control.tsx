'use client'

import { differenceInMonths, parseISO } from 'date-fns'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { getPendingActions } from '@/lib/pending-actions'
import type { Sale } from '@/lib/sales'
import type { StrategyConfig } from '@/lib/strategy-config'
import type { CalculatedPosition } from '@/lib/types'

export function PendingActions({ positions, sales, config, ccl }: { positions: CalculatedPosition[]; sales: Sale[]; config: StrategyConfig; ccl: number }) {
  const actions = getPendingActions(positions, sales, config, ccl)
  return <Card><CardHeader className="pb-3"><CardTitle>Acciones pendientes ({actions.length})</CardTitle></CardHeader><CardContent>{actions.length ? <ul className="flex flex-col gap-2">{actions.map(a => <li key={a.key} className={a.priority <= 1 || a.text.includes('vencida') ? 'text-sm text-loss' : 'text-sm text-foreground'}>{a.text}</li>)}</ul> : <p className="text-sm text-muted-foreground">Nada para hacer hoy</p>}<p className="mt-3 text-sm text-muted-foreground">Revisá las cotizaciones y los cálculos antes de operar. El tope supone que el dinero vendido sale de la cartera medida; si vendés toda la cartera, su peso deja de estar definido.</p></CardContent></Card>
}

export function PortfolioControl({ positions, config }: { positions: CalculatedPosition[]; config: StrategyConfig }) {
  const total = positions.reduce((sum, p) => sum + p.currentValue, 0)
  const percent = (value: number) => total > 0 ? value / total * 100 : 0
  const themes = new Map<string, number>()
  positions.forEach(p => { const theme = p.theme.trim() || 'Sin tema'; themes.set(theme, (themes.get(theme) ?? 0) + p.currentValue) })
  const argentina = positions.filter(p => p.role === 'bono' || p.market === 'MERVAL' || p.theme.trim().toLocaleLowerCase('es').includes('argentina')).reduce((sum, p) => sum + p.currentValue, 0)
  const bonds = positions.filter(p => p.market === 'BOND').reduce((sum, p) => sum + p.currentValue, 0)
  const roles = (['nucleo', 'satelite', 'bono'] as const).map(role => ({ role, value: percent(positions.filter(p => p.role === role).reduce((sum,p) => sum + p.currentValue, 0)) }))
  const core = roles[0].value
  const startDate = config.coreStartDate ? parseISO(config.coreStartDate) : null
  const months = startDate && Number.isFinite(startDate.getTime()) ? Math.max(0, differenceInMonths(new Date(), startDate)) : null
  const expectedCore = months === null ? null : months <= 12
    ? config.coreStartingPercent + (config.coreTarget12Months - config.coreStartingPercent) * months / 12
    : months <= 24
      ? config.coreTarget12Months + (config.coreTarget24Months - config.coreTarget12Months) * (months - 12) / 12
      : config.coreTarget24Months
  return <details className="rounded-xl border border-border bg-card text-card-foreground"><summary className="cursor-pointer p-5 font-semibold">Control de cartera</summary><div className="flex flex-col gap-5 px-5 pb-5 text-sm">
    {total <= 0 ? <p className="text-muted-foreground">Cargá posiciones con precio actual para calcular la distribución.</p> : <>
      <section className="flex flex-col gap-2"><h3 className="font-semibold">Peso por tema</h3>{[...themes].map(([theme,value]) => <p key={theme} className={percent(value) > config.themeLimit ? 'text-loss' : 'text-foreground'}>{theme}: {percent(value).toFixed(2)}%{percent(value) > config.themeLimit ? ` · supera el tope de ${config.themeLimit}%` : ''}</p>)}</section>
      <section><h3 className="font-semibold">Exposición Argentina</h3><p className={percent(argentina) > config.argentinaLimit ? 'text-loss' : 'text-foreground'}>{percent(argentina).toFixed(2)}% · tope {config.argentinaLimit}%{percent(argentina) > config.argentinaLimit ? ' · tope superado' : ''}</p><p className="text-muted-foreground">Incluye bonos, acciones locales y posiciones con tema Argentina.</p></section>
      <section><h3 className="font-semibold">Solo bonos</h3><p className={percent(bonds) > config.bondLimit ? 'text-loss' : 'text-foreground'}>{percent(bonds).toFixed(2)}% · tope {config.bondLimit}%{percent(bonds) > config.bondLimit ? ' · tope superado' : ''}</p></section>
      <section className="flex flex-col gap-2"><h3 className="font-semibold">Núcleo, satélite y bonos</h3>{roles.map(({role,value}) => <p key={role}>{role === 'nucleo' ? 'Núcleo' : role === 'satelite' ? 'Satélite' : 'Bonos'}: {value.toFixed(2)}%</p>)}{[12,24].map(months => { const target = months === 12 ? config.coreTarget12Months : config.coreTarget24Months; return <div key={months} className="flex flex-col gap-1"><div className="flex justify-between gap-2"><span>Núcleo · meta a {months} meses: {target}%</span><span>{core.toFixed(2)}%</span></div><progress className="w-full accent-primary" max={target || 100} value={Math.min(core, target || 100)} aria-label={`Avance del núcleo hacia la meta de ${months} meses`} /></div> })}{expectedCore === null ? <p>Cargá la fecha de inicio en Ajustes de estrategia</p> : <p>Hoy debería estar en {expectedCore.toFixed(2)}% · estás en {core.toFixed(2)}% · {core >= expectedCore ? 'adelantado' : 'atrasado'} {Math.abs(core - expectedCore).toFixed(2)} puntos</p>}</section>
    </>}</div></details>
}
