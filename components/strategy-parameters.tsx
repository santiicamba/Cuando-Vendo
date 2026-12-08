'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { DEFAULT_STRATEGY, getStrategyConfig, saveStrategyConfig, type StrategyConfig } from '@/lib/strategy-config'

type NumericKey = { [K in keyof StrategyConfig]: StrategyConfig[K] extends number ? K : never }[keyof StrategyConfig]
type Setting = { key: NumericKey; label: string; min: number; max?: number; step?: number }

const groups: { title: string; description?: string; fields: Setting[] }[] = [
  { title: 'Escalones de venta', description: 'Rendimiento en USD y porcentaje de unidades a vender. Los primeros tres usan las unidades originales; el cuarto, las restantes.', fields: [
    { key: 'sale1Return', label: 'Escalón 1 · rendimiento (%)', min: 0 }, { key: 'sale1Fraction', label: 'Escalón 1 · venta (%)', min: 0, max: 100 },
    { key: 'sale2Return', label: 'Escalón 2 · rendimiento (%)', min: 0 }, { key: 'sale2Fraction', label: 'Escalón 2 · venta (%)', min: 0, max: 100 },
    { key: 'sale3Return', label: 'Escalón 3 · rendimiento (%)', min: 0 }, { key: 'sale3Fraction', label: 'Escalón 3 · venta (%)', min: 0, max: 100 },
    { key: 'sale4Return', label: 'Escalón 4 · rendimiento (%)', min: 0 }, { key: 'sale4Fraction', label: 'Escalón 4 · venta restante (%)', min: 0, max: 100 },
  ] },
  { title: 'Protección y revisión', fields: [
    { key: 'trailingStop', label: 'Trailing stop desde el máximo (%)', min: 0, max: 100 },
    { key: 'stopAlert', label: 'Alerta de stop (%)', min: -100, max: 0 },
    { key: 'hardStop', label: 'Stop duro (%)', min: -100, max: 0 },
    { key: 'reviewDays', label: 'Revisar después de (días)', min: 0, step: 1 },
    { key: 'reviewReturn', label: 'Revisar si el rendimiento es menor a (%)', min: 0 },
    { key: 'expiredDays', label: 'Vencida después de (días)', min: 0, step: 1 },
  ] },
  { title: 'Límites de cartera', fields: [
    { key: 'positionLimit', label: 'Tope por posición (%)', min: 0, max: 100 },
    { key: 'themeLimit', label: 'Tope por tema (%)', min: 0, max: 100 },
    { key: 'argentinaLimit', label: 'Argentina · bonos y acciones (%)', min: 0, max: 100 },
    { key: 'bondLimit', label: 'Solo bonos (%)', min: 0, max: 100 },
    { key: 'transferDays', label: 'Transferir ganancia al núcleo (días)', min: 0, step: 1 },
  ] },
  { title: 'Núcleo', fields: [
    { key: 'coreTarget12Months', label: 'Meta a 12 meses (%)', min: 0, max: 100 },
    { key: 'coreTarget24Months', label: 'Meta a 24 meses (%)', min: 0, max: 100 },
    { key: 'coreStartingPercent', label: 'Porcentaje inicial (%)', min: 0, max: 100 },
  ] },
]

export function StrategyParameters() {
  const [config, setConfig] = useState(getStrategyConfig)
  const [formVersion, setFormVersion] = useState(0)

  function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const next = { ...config }
    for (const group of groups) {
      for (const field of group.fields) next[field.key] = Number(data.get(field.key))
    }
    next.coreStartDate = String(data.get('coreStartDate') ?? '')
    if (next.reviewDays > next.expiredDays || next.hardStop > next.stopAlert || next.sale1Fraction + next.sale2Fraction + next.sale3Fraction > 100) {
      toast.error('Revisá los plazos, los stops y las fracciones de venta originales.')
      return
    }
    try {
      saveStrategyConfig(next)
      setConfig(next)
      toast.success('Parámetros guardados')
    } catch {
      toast.error('No se pudieron guardar los parámetros.')
    }
  }

  function restoreDefaults() {
    try {
      const defaults = { ...DEFAULT_STRATEGY, bonds: {} }
      saveStrategyConfig(defaults)
      setConfig(defaults)
      setFormVersion(version => version + 1)
      toast.success('Valores por defecto restaurados')
    } catch {
      toast.error('No se pudieron restaurar los valores.')
    }
  }

  return (
    <form key={formVersion} onSubmit={handleSave} className="flex flex-col gap-6">
      <div>
        <h3 className="font-semibold">Parámetros de estrategia</h3>
        <p className="text-sm text-muted-foreground">Configurá tus referencias personales. Se guardan en este navegador y se incluyen en el respaldo; los parámetros de satélites se aplican a las tarjetas.</p>
      </div>
      {groups.map(group => (
        <fieldset key={group.title} className="flex flex-col gap-3">
          <legend className="font-medium">{group.title}</legend>
          {group.description && <p className="text-sm text-muted-foreground">{group.description}</p>}
          <FieldGroup className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {group.fields.map(field => (
              <Field key={field.key}>
                <FieldLabel htmlFor={field.key}>{field.label}</FieldLabel>
                <Input id={field.key} name={field.key} type="number" required min={field.min} max={field.max} step={field.step ?? 'any'} defaultValue={config[field.key]} />
              </Field>
            ))}
            {group.title === 'Núcleo' && (
              <Field>
                <FieldLabel htmlFor="coreStartDate">Fecha de inicio</FieldLabel>
                <Input id="coreStartDate" name="coreStartDate" type="date" defaultValue={config.coreStartDate} />
              </Field>
            )}
          </FieldGroup>
        </fieldset>
      ))}
      <p className="text-sm text-muted-foreground">Los tres objetivos de precio y la invalidación de cada bono se configurarán por bono en la fase 3.</p>
      <div className="flex flex-wrap gap-2">
        <Button type="submit">Guardar parámetros</Button>
        <Button type="button" variant="outline" onClick={restoreDefaults}>Restaurar valores por defecto</Button>
      </div>
    </form>
  )
}
