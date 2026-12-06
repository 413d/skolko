import { useEffect, type FC } from 'react';
import { useUnit } from 'effector-react';

import {
  $rates,
  $isRatesLoading,
  $ratesError,
  $ratesFetchedAt,
  ratesInited,
} from '../model/rates';

import { RatesError } from './rates-error';
import { RatesFetchDate } from './rates-fetch-date';
import { CurrencyLineAdd } from './currency-line-add';
import { CurrencyLines } from './currency-lines';

type Props = {
  id?: string;
  className?: string;
};

export const CurrenciesConverter: FC<Props> = ({
  id,
  className,
}) => {
  const [
    rates,
    isRatesLoading,
    ratesError,
    ratesFetchedAt,
    initRates,
  ] = useUnit([
    $rates,
    $isRatesLoading,
    $ratesError,
    $ratesFetchedAt,
    ratesInited,
  ] as const);

  useEffect(() => {
    initRates();
  }, [initRates]);

  return (
    <div className={className}>
      <RatesError
        hasData={rates !== undefined}
        errorMessage={ratesError}
        onRetry={rates === undefined && !isRatesLoading ? () => initRates() : undefined}
      />
      {(rates !== undefined || isRatesLoading || !ratesError) && (
        <section
          aria-label="Currency converter"
          className="rounded-xl border border-border bg-card p-2 text-card-foreground shadow-xs sm:p-4"
        >
          <RatesFetchDate date={ratesFetchedAt} isLoading={isRatesLoading} />
          <CurrencyLines converterId={id} rates={rates} isRatesLoading={isRatesLoading} />
          {rates !== undefined && (
            <CurrencyLineAdd
              className="mt-3 w-full"
              rates={rates}
              isRatesLoading={isRatesLoading}
            />
          )}
        </section>
      )}
    </div>
  );
};
