'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { saveStrategyConfig, type StrategyConfig } from '@/lib/strategy-config'
import type { CalculatedPosition, InvestmentThesis } from '@/lib/types'
import { hasThesis } from '@/lib/pending-actions'

export function PositionThesis({ position, config, onSave }: { position: CalculatedPosition; config: StrategyConfig; onSave: (thesis: InvestmentThesis) => void }) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [wrongIf, setWrongIf] = useState('')
  const [invalidation, setInvalidation] = useState('')
  const [review, setReview] = useState('')
  const [targets, setTargets] = useState(['', '', ''])
  const bond = position.market === 'BOND'
  const merval = position.market === 'MERVAL'
  const hasPurchaseCost = merval ? position.avgPurchasePriceARS > 0 : position.purchasePriceUSD > 0
  const bondStrategy = config.bonds[position.ticker]
  function edit() {
    setReason(position.thesis?.reason ?? '')
    setWrongIf(position.thesis?.wrongIf ?? '')
    const strategy = config.bonds[position.ticker]
    const currentInvalidation = bond ? strategy?.invalidationUSD : position.thesis?.invalidationUSD
    setInvalidation(currentInvalidation ? String(currentInvalidation) : '')
    setReview(position.thesis?.reviewDate ?? '')
    setTargets([0, 1, 2].map(i => strategy?.priceTargetsUSD?.[i] ? String(strategy.priceTargetsUSD[i]) : ''))
    setOpen(true)
  }
  const values = targets.map(v => v.trim() ? Number(v) : null)
  const valid = (!invalidation || Number(invalidation) > 0) && values.every(v => v === null || Number.isFinite(v) && v > 0) && values.filter((v): v is number => v !== null).every((v, i, a) => i === 0 || v > a[i - 1])
  function save(event: React.FormEvent) {
    event.preventDefault()
    if (!valid) return
    if (bond) saveStrategyConfig({ ...config, bonds: { ...config.bonds, [position.ticker]: { ...bondStrategy, priceTargets: bondStrategy?.priceTargets ?? [null, null, null], invalidationPrice: bondStrategy?.invalidationPrice ?? null, priceTargetsUSD: values as [number | null, number | null, number | null], invalidationUSD: invalidation ? Number(invalidation) : null } } })
    onSave({ reason: reason.trim(), wrongIf: wrongIf.trim(), invalidationUSD: invalidation ? Number(invalidation) : null, reviewDate: review })
    setOpen(false)
  }
  return <>
    <div className="flex flex-wrap items-center justify-between gap-2">
      {hasThesis(position) ? <span className="text-sm">Tesis: {position.thesis!.reason}</span> : <Badge className="border-amber-300 bg-amber-100 text-amber-950">Sin tesis</Badge>}
      <Button variant="outline" size="sm" onClick={edit}>Editar tesis{bond ? ' y objetivos' : ''}</Button>
    </div>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>Tesis · {position.ticker}</DialogTitle><DialogDescription>Una tesis completa requiere los cuatro campos. Los precios son referencias, no órdenes.</DialogDescription></DialogHeader>
      <form onSubmit={save} className="flex flex-col gap-4">
        <div className="flex flex-col gap-2"><Label htmlFor={`reason-${position.id}`}>Por qué compré</Label><Input id={`reason-${position.id}`} maxLength={240} value={reason} onChange={e => setReason(e.target.value)} /></div>
        <div className="flex flex-col gap-2"><Label htmlFor={`wrong-${position.id}`}>Me equivoco si...</Label><Textarea id={`wrong-${position.id}`} maxLength={500} value={wrongIf} onChange={e => setWrongIf(e.target.value)} /></div>
        <div className="flex flex-col gap-2"><Label htmlFor={`invalidation-${position.id}`}>{bond ? 'Precio de invalidación (USD por 100 VN)' : 'Precio de invalidación (USD por unidad)'}</Label><Input id={`invalidation-${position.id}`} type="number" min="0.000001" step="any" value={invalidation} onChange={e => setInvalidation(e.target.value)} /><Button type="button" variant="outline" size="sm" disabled={!hasPurchaseCost} onClick={() => setInvalidation(((merval ? position.avgPurchasePriceARS : position.purchasePriceUSD * (bond ? 100 : 1)) * 0.8).toFixed(2))}>Sugerir -20% sobre mi costo</Button>{!merval && !hasPurchaseCost && <p className="text-sm text-muted-foreground">Falta el CCL de compra</p>}</div>
        <div className="flex flex-col gap-2"><Label htmlFor={`review-${position.id}`}>Fecha de revisión</Label><Input aria-label="Fecha de revisión" id={`review-${position.id}`} type="date" value={review} onChange={e => setReview(e.target.value)} /></div>
        {bond && <fieldset className="flex flex-col gap-3"><legend className="font-medium">Bono · cotización en USD por 100 VN</legend><p className="text-sm text-muted-foreground">Los primeros dos objetivos venden un tercio de la posición original; el tercero vende el resto.</p>{(bondStrategy?.priceTargets?.some(value => value !== null) || bondStrategy?.invalidationPrice != null) && <p className="text-sm text-muted-foreground">Valores anteriores en ARS: objetivos {bondStrategy?.priceTargets?.map(value => value ?? '—').join(', ') ?? '—'}; invalidación {bondStrategy?.invalidationPrice ?? '—'}. Cargalos de nuevo en USD.</p>}{targets.map((target, i) => <div key={i} className="flex flex-col gap-2"><Label htmlFor={`bond-${position.id}-${i}`}>Objetivo {i + 1} (USD por 100 VN)</Label><Input id={`bond-${position.id}-${i}`} type="number" min="0.000001" step="any" value={target} onChange={e => setTargets(old => old.map((v, n) => n === i ? e.target.value : v))} /></div>)}</fieldset>}
        {!valid && <p className="text-sm text-destructive">Ingresá precios positivos y objetivos en orden ascendente.</p>}
        <DialogFooter><Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancelar</Button><Button type="submit" disabled={!valid}>Guardar</Button></DialogFooter>
      </form></DialogContent></Dialog>
  </>
}
