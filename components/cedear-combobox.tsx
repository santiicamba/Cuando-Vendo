'use client'

import * as React from 'react'
import { Check, ChevronsUpDown, Search } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { CEDEARS, type CEDEAR } from '@/lib/cedears'

interface CEDEARComboboxProps {
  value: string
  selected?: CEDEAR | null
  onSelect: (cedear: CEDEAR | null) => void
  disabled?: boolean
}

export function CEDEARCombobox({ value, selected, onSelect, disabled }: CEDEARComboboxProps) {
  const [open, setOpen] = React.useState(false)
  const [manual, setManual] = React.useState(false)
  const [ticker, setTicker] = React.useState('')
  const [name, setName] = React.useState('')
  const [ratio, setRatio] = React.useState('')
  const [yahooSymbol, setYahooSymbol] = React.useState('')
  const [market, setMarket] = React.useState('NYSE')
  const selectedCedear = selected ?? CEDEARS.find(c => c.ticker === value)
  const cleanTicker = ticker.trim().toUpperCase()
  const cleanYahooSymbol = yahooSymbol.trim().toUpperCase()
  const validSymbol = (symbol: string) => /^[A-Z0-9^][A-Z0-9.\-=^]{0,29}$/.test(symbol)
  const alreadyListed = CEDEARS.some(c => c.ticker.toUpperCase() === cleanTicker)
  const valid = validSymbol(cleanTicker) && !alreadyListed && name.trim().length > 0 &&
    Number.isFinite(Number(ratio)) && Number(ratio) > 0 && (!cleanYahooSymbol || validSymbol(cleanYahooSymbol))

  const selectManual = () => {
    if (!valid) return
    onSelect({ ticker: cleanTicker, name: name.trim(), ratio: Number(ratio), market, yahooSymbol: cleanYahooSymbol || undefined })
    setOpen(false)
    setManual(false)
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" role="combobox" aria-expanded={open} disabled={disabled} className="w-full justify-between bg-card border-border hover:bg-secondary/50">
          {selectedCedear ? (
            <span className="flex items-center gap-2 truncate"><span className="font-semibold">{selectedCedear.ticker}</span><span className="text-muted-foreground truncate">{selectedCedear.name}</span></span>
          ) : (
            <span className="text-muted-foreground flex items-center gap-2"><Search className="w-4 h-4" />Buscar activo...</span>
          )}
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[min(400px,90vw)] p-0" align="start">
        {manual ? (
          <div className="flex flex-col gap-3 p-4">
            <p className="font-semibold">Cargar ticker manualmente</p>
            <div className="flex flex-col gap-1"><Label htmlFor="manual-ticker">Ticker</Label><Input id="manual-ticker" value={ticker} onChange={e => setTicker(e.target.value)} maxLength={30} /></div>
            {alreadyListed && <p className="text-sm text-destructive">Este ticker ya está en la lista. Buscalo en el selector.</p>}
            <div className="flex flex-col gap-1"><Label htmlFor="manual-name">Nombre</Label><Input id="manual-name" value={name} onChange={e => setName(e.target.value)} maxLength={120} /></div>
            <div className="flex flex-col gap-1"><Label htmlFor="manual-ratio">Ratio</Label><Input id="manual-ratio" type="number" min="0.01" step="any" value={ratio} onChange={e => setRatio(e.target.value)} /></div>
            <div className="flex flex-col gap-1"><Label htmlFor="manual-yahoo">Símbolo de Yahoo (opcional)</Label><Input id="manual-yahoo" value={yahooSymbol} onChange={e => setYahooSymbol(e.target.value)} maxLength={30} /></div>
            <div className="flex flex-col gap-1"><Label htmlFor="manual-market">Mercado</Label><select id="manual-market" className="h-9 rounded-md border border-input bg-background px-3 text-foreground" value={market} onChange={e => setMarket(e.target.value)}><option value="NYSE">NYSE</option><option value="NASDAQ">NASDAQ</option><option value="NYSE Arca">NYSE Arca</option><option value="MERVAL">MERVAL</option><option value="BOND">Bono (precio por 100 VN)</option><option value="OTRO">Otro</option></select></div>
            <div className="flex gap-2"><Button type="button" variant="outline" onClick={() => setManual(false)}>Volver</Button><Button type="button" disabled={!valid} onClick={selectManual}>Seleccionar activo</Button></div>
          </div>
        ) : (
          <>
            <Command>
              <CommandInput placeholder="Buscar por ticker o nombre..." />
              <CommandList>
                <CommandEmpty>No se encontró ningún activo.</CommandEmpty>
                <CommandGroup>
                  {CEDEARS.map(cedear => (
                    <CommandItem key={cedear.ticker} value={`${cedear.ticker} ${cedear.name}`} onSelect={() => { onSelect(cedear.ticker === value ? null : cedear); setOpen(false) }}>
                      <Check className={cn('mr-2 h-4 w-4', value === cedear.ticker ? 'opacity-100' : 'opacity-0')} />
                      <div className="flex flex-1 min-w-0 flex-col gap-1">
                        <div className="flex items-center gap-2"><span className="font-semibold text-foreground">{cedear.ticker}</span><span className="text-muted-foreground truncate">{cedear.name}</span></div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><span>{cedear.market}</span><span>Ratio {cedear.ratio}:1</span>{cedear.kind === 'leveraged' && <Badge variant="secondary">apalancado/inverso</Badge>}</div>
                      </div>
                    </CommandItem>
                  ))}
                </CommandGroup>
              </CommandList>
            </Command>
            <div className="border-t p-2"><Button type="button" variant="ghost" className="w-full justify-start" onClick={() => setManual(true)}>Cargar ticker manualmente</Button></div>
          </>
        )}
      </PopoverContent>
    </Popover>
  )
}
