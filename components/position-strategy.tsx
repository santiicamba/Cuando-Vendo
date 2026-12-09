'use client'

import { useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { calculatePortfolioWeight, calculateSale, getStrategyStatus, getTrailingInfo } from '@/lib/strategy'
import type { StrategyConfig } from '@/lib/strategy-config'
import { formatARS, formatUSD, type CalculatedPosition, type Position } from '@/lib/types'
import { cn } from '@/lib/utils'

type EditableStrategy = Pick<Position, 'role' | 'theme' | 'unitsSold' | 'stepsDone'>

export function PositionStrategy({ position, config, cclRate, portfolioValue, onUpdate }: { position: CalculatedPosition; config: StrategyConfig; cclRate: number; portfolioValue: number; onUpdate: (updates: EditableStrategy) => void }) {
  const [editing, setEditing] = useState(false)
  const [selling, setSelling] = useState(false)
  const [role, setRole] = useState<Position['role']>(position.role)
  const [theme, setTheme] = useState(position.theme)
  const [unitsSold, setUnitsSold] = useState(String(position.unitsSold))
  const [stepsDone, setStepsDone] = useState(position.stepsDone)
  const status = getStrategyStatus(position, config)
  const trailing = position.role === 'satelite' ? getTrailingInfo(position, config) : null
  const sale = calculateSale(position, status, cclRate)
  const weight = calculatePortfolioWeight(position, portfolioValue)
  const validUnits = unitsSold.trim() !== '' && Number.isSafeInteger(Number(unitsSold)) && Number(unitsSold) >= 0

  function openEdit() {
    setRole(position.market === 'BOND' ? 'bono' : position.role === 'bono' ? 'satelite' : position.role); setTheme(position.theme); setUnitsSold(String(position.unitsSold)); setStepsDone(position.stepsDone); setEditing(true)
  }

  return <>
    <div className="flex flex-col gap-3 rounded-lg border border-border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Badge variant="outline" className={cn('text-sm', status.kind === 'none' && 'border-success text-success', ['step', 'overdue', 'review'].includes(status.kind) && 'border-amber-600 text-amber-800', status.kind === 'alert' && 'border-orange-600 text-orange-800', ['stop', 'trailing', 'expired'].includes(status.kind) && 'border-loss text-loss', ['missing', 'bond'].includes(status.kind) && 'text-muted-foreground')}>{status.label}</Badge>
        <Button variant="ghost" size="sm" onClick={openEdit}>Editar estrategia</Button>
      </div>
      <p className="text-sm text-muted-foreground">{position.role === 'satelite' ? 'Satélite' : position.role === 'nucleo' ? 'Núcleo' : 'Bono'}{position.theme ? ` · ${position.theme}` : ''} · Peso en cartera: {weight === null ? '—' : `${weight.toFixed(2)}%`}</p>
      {position.role === 'satelite' && <p className="text-sm text-muted-foreground">Unidades originales: {position.totalQuantity + position.unitsSold} · Vendidas: {position.unitsSold}{status.kind === 'overdue' && status.step ? ` · Próximo: escalón ${status.step}` : ''}</p>}
      {trailing && <p className="text-sm text-muted-foreground">Trailing · Máximo: {formatUSD(trailing.maxPriceUSD)} · Salida: {formatUSD(trailing.exitPriceUSD)} · Distancia: {trailing.distancePercent === null ? '—' : `${trailing.distancePercent.toFixed(2)}%`}</p>}
      {(position.priceFetchError || !position.priceUpdatedAt) && <p className="text-sm text-muted-foreground">Cotización no confirmada: verificá el precio antes de operar.</p>}
      <Button variant="outline" size="sm" onClick={() => setSelling(true)}>Cuánto vendo hoy</Button>
    </div>
    <Dialog open={editing} onOpenChange={setEditing}><DialogContent><DialogHeader><DialogTitle>Editar estrategia · {position.ticker}</DialogTitle><DialogDescription>Registrá ventas y escalones anteriores sin modificar las compras. Las ventas registradas en el historial no pueden quitarse desde aquí.</DialogDescription></DialogHeader>
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2"><Label htmlFor={`role-${position.id}`}>Rol</Label><select id={`role-${position.id}`} className="h-10 rounded-md border border-input bg-background px-3 text-foreground" value={role} onChange={event => setRole(event.target.value as Position['role'])}>{position.market === 'BOND' ? <option value="bono">Bono</option> : <><option value="satelite">Satélite</option><option value="nucleo">Núcleo</option></>}</select></div>
        <div className="flex flex-col gap-2"><Label htmlFor={`theme-${position.id}`}>Tema</Label><Input id={`theme-${position.id}`} value={theme} onChange={event => setTheme(event.target.value)} maxLength={200} /></div>
        <div className="flex flex-col gap-2"><Label htmlFor={`sold-${position.id}`}>Unidades vendidas anteriormente</Label><Input id={`sold-${position.id}`} type="number" min="0" step="1" value={unitsSold} onChange={event => setUnitsSold(event.target.value)} aria-invalid={!validUnits} /></div>
        <fieldset className="flex flex-wrap gap-4"><legend className="text-sm font-medium">Escalones ejecutados</legend>{[1, 2, 3, 4].map(step => <label key={step} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={stepsDone.includes(step)} onChange={event => setStepsDone(event.target.checked ? [...stepsDone, step] : stepsDone.filter(item => item !== step))} />{step}</label>)}</fieldset>
      </div><DialogFooter><Button variant="outline" onClick={() => setEditing(false)}>Cancelar</Button><Button disabled={!validUnits} onClick={() => { if (!validUnits) return; onUpdate({ role, theme: theme.trim(), unitsSold: Number(unitsSold), stepsDone: [...stepsDone].sort() }); setEditing(false) }}>Guardar</Button></DialogFooter></DialogContent></Dialog>
    <Dialog open={selling} onOpenChange={setSelling}><DialogContent><DialogHeader><DialogTitle>Cuánto vendo hoy · {position.ticker}</DialogTitle><DialogDescription>{status.label}</DialogDescription></DialogHeader>
      {!sale ? <p className="text-sm">No hay una venta automática activa o faltan datos de precio y CCL.</p> : sale.units === 0 ? <div className="flex flex-col gap-3"><p className="text-sm">No alcanza para dividir. Opciones: vender todo o mantener con trailing</p>{status.step && !position.stepsDone.includes(status.step) && <Button variant="outline" onClick={() => { const step = status.step; if (step && window.confirm(`¿Omitir el escalón ${step} sin registrar una venta?`)) { onUpdate({ role: position.role, theme: position.theme, unitsSold: position.unitsSold, stepsDone: [...position.stepsDone, step].sort() }); setSelling(false) } }}>Omitir escalón {status.step}</Button>}</div> : <div className="flex flex-col gap-2 text-sm">
        <p>Vender: <strong>{sale.units} unidades</strong> (teórico: {sale.theoreticalUnits.toFixed(2)}; diferencia: {sale.roundingDifference >= 0 ? '+' : ''}{sale.roundingDifference.toFixed(2)} unidades)</p>
        <p>Recuperás: {formatUSD(sale.proceedsUSD)} · {formatARS(sale.proceedsARS)}</p>
        <p>Capital recuperado: {formatUSD(sale.capitalRecoveredUSD)} · {formatARS(sale.capitalRecoveredUSD * cclRate)}</p>
        <p>Resultado realizado: {formatUSD(sale.gainUSD)} · {formatARS(sale.gainUSD * cclRate)}</p>
        <p>Quedan: {sale.remainingUnits} unidades</p><p className="text-muted-foreground">Estimación al precio y CCL actuales; no incluye comisiones ni impuestos.</p>
      </div>}</DialogContent></Dialog>
  </>
}
