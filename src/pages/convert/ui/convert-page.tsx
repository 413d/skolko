import type { FC } from 'react';

import type { CustomShareHandler, SharedCurrency } from '@/features/share-currencies';
import { ConverterWithPresets } from '@/widgets/converter-with-presets';

type ConvertPageProps = {
  externalSharedCurrencies?: SharedCurrency[];
  onCustomShare?: CustomShareHandler;
};

export const ConvertPage: FC<ConvertPageProps> = ({
  externalSharedCurrencies,
  onCustomShare,
}) => (
  <ConverterWithPresets
    className="max-w-4xl mx-auto"
    externalSharedCurrencies={externalSharedCurrencies}
    onCustomShare={onCustomShare}
  />
);
