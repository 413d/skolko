import { useState } from 'react';
import { Check, ChevronsUpDown } from 'lucide-react';

import {
  cn,
  Button,
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/shared/ui';

import type { CurrencyCode } from '../model';

type Props = {
  currencies: CurrencyCode[];
  currency: CurrencyCode | undefined;
  onSelectCurrency: (currency: CurrencyCode) => void;
  'aria-label'?: string;
};

export const CurrencySelect = ({
  currencies,
  currency,
  onSelectCurrency,
  'aria-label': ariaLabel,
}: Props) => {
  const [open, setOpen] = useState(false);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-label={ariaLabel ?? (currency ? `Currency: ${currency}` : 'Select currency')}
          className="w-21 shrink-0 justify-between gap-1 px-2 font-mono font-medium cursor-pointer sm:w-26 sm:gap-1.5 sm:px-2.5"
        >
          <span className="truncate">{currency ?? 'Select'}</span>
          <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>

      <PopoverContent className="w-60 p-0 sm:w-64" align="end">
        <Command>
          <CommandInput placeholder="Search currency..." className="h-9" />
          <CommandList className="max-h-64 min-h-0 flex-1 sm:max-h-72">
            <CommandEmpty>No matching currency.</CommandEmpty>
            <CommandGroup>
              {currencies.map((code) => (
                <CommandItem
                  key={code}
                  value={code}
                  className="font-mono font-medium"
                  onSelect={() => {
                    onSelectCurrency(code);
                    setOpen(false);
                  }}
                >
                  {code}
                  <Check
                    className={cn(
                      'ml-auto',
                      currency === code ? 'opacity-100' : 'opacity-0',
                    )}
                  />
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
};
