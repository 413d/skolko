import { dateToCommonString } from '@/shared/lib/date';

export const RatesFetchDate = (props: {
  date?: Date;
  isLoading?: boolean;
}) => {
  if (!props.isLoading && !props.date) return null;

  return (
    <p
      className="mb-2.5 flex justify-end text-xs tabular-nums text-muted-foreground select-none cursor-default"
      aria-live="polite"
    >
      {props.isLoading ? (
        <>
          <span className="inline-block h-4 w-28 rounded-md bg-primary/10 animate-pulse" aria-hidden="true" />
          <span className="sr-only">Updating exchange rates</span>
        </>
      ) : (
        props.date && <span>Updated {dateToCommonString(props.date)}</span>
      )}
    </p>
  );
};
