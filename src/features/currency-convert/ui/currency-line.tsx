import { useEffect, useRef, useState } from 'react';
import { Check, Copy, GripVertical, Trash2 } from 'lucide-react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { DraggableAttributes } from '@dnd-kit/core';
import type { SyntheticListenerMap } from '@dnd-kit/core/dist/hooks/utilities';

import { cn, Button } from '@/shared/ui';

import { CurrencySelect, type CurrencyCode } from '@/entities/currency';

import { createNumberFormatter } from '../lib/format';
import { AmountInput, AmountInputSkeleton } from './amount-input';

type Props = {
  className?: string;
  currencies: CurrencyCode[];
  amount: number;
  currency: CurrencyCode;
  onAmountChange: (newAmount: number) => void;
  onCurrencyChange: (newCurrency: CurrencyCode) => void;
  onDelete: () => void;
  onCopy?: () => Promise<boolean> | boolean;
};

const overlayFormatter = createNumberFormatter();

const CurrencyLineContent = ({
  currencies,
  amount,
  currency,
  onAmountChange,
  onCurrencyChange,
  onDelete,
  onCopy,
  dragAttributes,
  dragListeners,
}: Omit<Props, 'className'> & {
  dragAttributes: DraggableAttributes;
  dragListeners: SyntheticListenerMap | undefined;
}) => {
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<number | undefined>(undefined);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (copyTimerRef.current !== undefined) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleCopy = async () => {
    if (!onCopy) return;
    const copiedOk = await onCopy();
    if (!isMountedRef.current || !copiedOk) return;
    setCopied(true);
    if (copyTimerRef.current !== undefined) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => setCopied(false), 1500);
  };

  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        className="h-9 w-6 shrink-0 cursor-grab touch-none text-muted-foreground hover:text-foreground active:cursor-grabbing sm:w-8"
        aria-label={`Reorder ${currency}`}
        title="Drag to reorder"
        {...dragAttributes}
        {...dragListeners}
      >
        <GripVertical className="size-4" />
      </Button>

      <AmountInput
        className="min-w-0 grow"
        value={amount}
        currency={currency}
        onChange={onAmountChange}
      />

      <CurrencySelect
        currencies={currencies}
        currency={currency}
        onSelectCurrency={onCurrencyChange}
        aria-label={`Change currency (${currency})`}
      />

      {onCopy !== undefined && (
        <Button
          className="cursor-pointer text-muted-foreground hover:text-foreground"
          variant="outline"
          size="icon"
          title={copied ? 'Copied' : `Copy ${currency} amount`}
          aria-label={copied ? `Copied ${currency}` : `Copy ${currency} amount`}
          onClick={() => void handleCopy()}
        >
          {copied ? <Check className="text-foreground" /> : <Copy />}
        </Button>
      )}

      <Button
        className="cursor-pointer text-muted-foreground hover:bg-destructive/10 hover:text-destructive-foreground"
        variant="ghost"
        size="icon"
        title={`Remove ${currency}`}
        aria-label={`Remove ${currency}`}
        onClick={onDelete}
      >
        <Trash2 />
      </Button>
    </>
  );
};

export const CurrencyLine = ({
  className,
  currency,
  ...props
}: Props) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: currency });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 1 : 0,
    position: isDragging ? 'relative' : undefined,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        'flex items-center gap-1 rounded-lg transition-opacity sm:gap-2',
        className,
        isDragging && 'opacity-40',
      )}
    >
      <CurrencyLineContent
        {...props}
        currency={currency}
        dragAttributes={attributes}
        dragListeners={listeners}
      />
    </div>
  );
};

export const CurrencyLineSkeleton = ({ className, canCopy }: { className?: string; canCopy?: boolean }) => (
  <div
    className={cn('flex items-center gap-1 select-none cursor-wait sm:gap-2', className)}
    role="status"
    aria-busy="true"
    aria-label="Loading currency row"
  >
    <div className="h-9 w-6 shrink-0 rounded-md bg-primary/10 animate-pulse sm:w-8" aria-hidden="true" />
    <AmountInputSkeleton />
    <div className="h-9 w-21 shrink-0 rounded-md bg-primary/10 animate-pulse sm:w-26" aria-hidden="true" />
    {canCopy && (<div className="size-9 shrink-0 rounded-md bg-primary/10 animate-pulse" aria-hidden="true" />)}
    <div className="size-9 shrink-0 rounded-md bg-primary/10 animate-pulse" aria-hidden="true" />
  </div>
);

export const CurrencyLineDragOverlay = (props: {
  currency: CurrencyCode;
  amount: number;
  canCopy?: boolean;
}) => (
  <div className="flex items-center gap-1 rounded-lg border bg-card p-1 shadow-lg sm:gap-2">
    <Button
      variant="ghost"
      size="icon"
      className="h-9 w-6 shrink-0 cursor-grabbing text-foreground sm:w-8"
      aria-hidden="true"
      tabIndex={-1}
    >
      <GripVertical className="size-4" />
    </Button>

    <div className="flex h-9 min-w-0 grow items-center rounded-md border bg-background pl-2.5 pr-8 text-base font-mono tabular-nums tracking-tight sm:pl-3 sm:pr-9 sm:text-sm">
      <span className="truncate">{overlayFormatter.format(props.amount) || '0'}</span>
    </div>

    <div className="flex h-9 w-21 shrink-0 items-center justify-between rounded-md border bg-background px-2 text-sm font-mono font-medium sm:w-26 sm:px-2.5">
      <span className="truncate">{props.currency}</span>
    </div>

    {props.canCopy && (
      <Button variant="outline" size="icon" disabled aria-hidden="true">
        <Copy />
      </Button>
    )}

    <Button variant="ghost" size="icon" disabled aria-hidden="true">
      <Trash2 />
    </Button>
  </div>
);
