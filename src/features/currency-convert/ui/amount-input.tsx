import { useRef, useState } from 'react';
import { CircleX } from 'lucide-react';

import { cn, Input } from '@/shared/ui';

import {
  createClearedDraft,
  getAmountDisplayValue,
  resolveDraftOnBlur,
  resolveDraftOnFocus,
  resolveDraftOnPropSync,
  type AmountDraft,
} from '../lib/amount-draft';
import { createNumberFormatter } from '../lib/format';

type Props = {
  value: number;
  onChange: (newAmount: number) => void;
  currency?: string;
  className?: string;
};

const formatter = createNumberFormatter();

export const AmountInput = ({
  value,
  onChange,
  currency,
  className,
}: Props) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<AmountDraft | null>(null);
  const [focused, setFocused] = useState(false);

  // Drops a draft typed against a stale value so it can never resurface.
  const activeDraft = resolveDraftOnPropSync(draft, focused, value);
  if (activeDraft !== draft) {
    setDraft(activeDraft);
  }

  const effectiveDisplayAmount = getAmountDisplayValue({
    draft: activeDraft,
    focused,
    value,
    format: formatter.format,
  });

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const filtered = e.target.value.replace(/[^\d.,]/g, '');
    const parsed = formatter.parse(filtered);
    setDraft({ text: filtered, basePropValue: value, parsed });
    onChange(parsed);
  };

  const handleFocus = () => {
    setFocused(true);
    setDraft((prev) => resolveDraftOnFocus(prev, value, formatter.format));
  };

  const handleBlur = () => {
    setFocused(false);
    setDraft((prev) => resolveDraftOnBlur(prev, value));
  };

  const handleClear = () => {
    setDraft(createClearedDraft(value));
    onChange(0);
    inputRef.current?.focus();
  };

  return (
    <div className={cn('relative', className)}>
      <Input
        ref={inputRef}
        type="text"
        inputMode="decimal"
        enterKeyHint="done"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        placeholder="0"
        value={effectiveDisplayAmount}
        onChange={handleChange}
        onFocus={handleFocus}
        onBlur={handleBlur}
        aria-label={currency ? `Amount in ${currency}` : 'Amount'}
        className="w-full min-w-px pr-8 pl-2.5 text-base font-mono tabular-nums tracking-tight sm:pr-9 sm:pl-3 sm:text-sm"
      />
      {effectiveDisplayAmount && (
        <button
          type="button"
          aria-label="Clear amount"
          title="Clear"
          className="absolute inset-y-0 right-0 flex cursor-pointer items-center justify-center rounded-r-md px-2 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 sm:px-2.5"
          onMouseDown={(e) => e.preventDefault()}
          onClick={handleClear}
        >
          <CircleX className="size-4" />
        </button>
      )}
    </div>
  );
};

export const AmountInputSkeleton = () => (
  <div
    className="h-9 grow rounded-md bg-primary/10 animate-pulse"
    aria-hidden="true"
  />
);
