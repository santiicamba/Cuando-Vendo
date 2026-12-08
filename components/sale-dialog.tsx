'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { saveSale } from '@/lib/store'
import { SALE_RULES, type Sale, type SaleRule } from '@/lib/sales'
import { formatUSD, type CalculatedPosition } from '@/lib/types'

export function SaleDialog({ position, cclRate, sale, open, onOpenChange }: { position: CalculatedPosition; cclRate: number; sale?: Sale; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [date, setDate] = useState(sale?.date ?? new Date().toLocaleDateString('en-CA'))
  const [units, setUnits] = useState(sale ? String(sale.units) : '')
  const isBond = position.market === 'BOND'
  const [price, setPrice] = useState(sale ? String(sale.priceARS * (isBond ? 100 : 1)) : position.theoreticalPrice > 0 ? String(Number((position.theoreticalPrice * (isBond ? 100 : 1)).toFixed(2))) : '')
  const [ccl, setCcl] = useState(String(sale?.ccl ?? cclRate))
  const [rule, setRule] = useState<SaleRule>(sale?.rule ?? 'otra')
  const [transferred, setTransferred] = useState(sale?.transferred ?? false)
  const [manualCost, setManualCost] = useState(sale?.manualCostUSD ? String(sale.manualCostUSD) : '')
  const needsManualCost = position.market === 'MERVAL' || position.purchases.some(p => !(p.cclAtPurchase > 0))
  const quantity = Number(units), salePrice = Number(price) / (isBond ? 100 : 1), rate = Number(ccl)
  const cost = needsManualCost ? Number(manualCost) : position.purchasePriceUSD
  const preview = quantity > 0 && salePrice > 0 && rate > 0 && cost > 0
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    try {
      saveSale(position.id, { date, units: quantity, priceARS: salePrice, ccl: rate, rule, transferred, ...(needsManualCost ? { manualCostUSD: Number(manualCost) } : {}) }, sale?.id)
      toast.success(sale ? 'Venta actualizada' : 'Venta registrada')
      onOpenChange(false)
    } catch (error) { toast.error(error instanceof Error ? error.message : 'No se pudo guardar la venta') }
  }
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>{sale ? 'Editar venta' : 'Registrar venta'} · {position.ticker}</DialogTitle><DialogDescription>El costo promedio se calcula con las compras y ventas anteriores a la fecha elegida. No incluye comisiones ni impuestos.</DialogDescription></DialogHeader>
    <form onSubmit={submit} className="flex flex-col gap-4"><FieldGroup className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Field><FieldLabel htmlFor="sale-date">Fecha</FieldLabel><Input id="sale-date" type="date" required max={new Date().toLocaleDateString('en-CA')} value={date} onChange={e => setDate(e.target.value)} /></Field>
      <Field><FieldLabel htmlFor="sale-units">Unidades</FieldLabel><Input id="sale-units" type="number" min="1" step="1" required value={units} onChange={e => setUnits(e.target.value)} /></Field>
      <Field><FieldLabel htmlFor="sale-price">{isBond ? 'Precio de venta (ARS por 100 VN)' : 'Precio por unidad (ARS)'}</FieldLabel><Input id="sale-price" type="number" min="0.01" step="any" required value={price} onChange={e => setPrice(e.target.value)} /></Field>
      <Field><FieldLabel htmlFor="sale-ccl">CCL del día</FieldLabel><Input id="sale-ccl" type="number" min="0.01" step="any" required value={ccl} onChange={e => setCcl(e.target.value)} /></Field>
      <Field><FieldLabel htmlFor="sale-rule">Regla aplicada</FieldLabel><select id="sale-rule" className="h-10 rounded-md border border-input bg-background px-3 text-foreground" value={rule} onChange={e => setRule(e.target.value as SaleRule)}>{Object.entries(SALE_RULES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
      {needsManualCost && <Field><FieldLabel htmlFor="sale-cost">Costo promedio de compra (USD por unidad)</FieldLabel><Input id="sale-cost" type="number" min="0.01" step="any" required value={manualCost} onChange={e => setManualCost(e.target.value)} /></Field>}
    </FieldGroup>
    {needsManualCost && <p className="text-sm text-muted-foreground">Falta el CCL real de compra: ingresá el costo promedio en USD correspondiente a la fecha de venta.</p>}
    {preview && <div className="rounded-lg bg-muted p-3 text-sm text-foreground"><p>Estimación con el costo actual; puede cambiar según la fecha.</p><p>Capital recuperado → satélite: {formatUSD(quantity * cost)}</p><p>Ganancia → núcleo: {formatUSD(quantity * (salePrice / rate - cost))}</p></div>}
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={transferred} onChange={e => setTransferred(e.target.checked)} />Ya lo transferí al núcleo</label>
    <DialogFooter><Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button><Button type="submit">Guardar venta</Button></DialogFooter></form></DialogContent></Dialog>
}
