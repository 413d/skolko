import { useEffect, useRef, type FC } from 'react';

import { CurrenciesConverter, useConverterActions, useCurrentCurrencies, useTempCurrencies } from '@/features/currency-convert';
import { PresetManager, usePreset } from '@/features/preset-management';
import {
  ShareCurrenciesButton,
  useSharedCurrencies,
  type CustomShareHandler,
  type SharedCurrency,
} from '@/features/share-currencies';
import { Button } from '@/shared/ui';
import { ListRestart } from 'lucide-react';

type ConverterWithPresetsProps = {
  className?: string;
  externalSharedCurrencies?: SharedCurrency[];
  onCustomShare?: CustomShareHandler;
};

export const ConverterWithPresets: FC<ConverterWithPresetsProps> = ({
  className,
  externalSharedCurrencies,
  onCustomShare,
}) => {
  const { onDelete: onConverterDeleted } = useConverterActions();
  const {
    provideTempCurrencies,
    applyTempCurrencies,
    clearTempCurrencies,
    isTempCurrencyMode,
  } = useTempCurrencies();

  const [sharedCurrencies, clearSharedCurrencies] = useSharedCurrencies();
  const hadUrlSharedRef = useRef(sharedCurrencies.length > 0);
  const appliedExternalRef = useRef<SharedCurrency[] | undefined>(undefined);

  useEffect(() => {
    if (sharedCurrencies.length > 0) {
      hadUrlSharedRef.current = true;
      provideTempCurrencies(sharedCurrencies.map(({ code, amount }) => ({ currency: code, amount: amount ?? 0 })));
      clearSharedCurrencies();
    }
  }, [sharedCurrencies, provideTempCurrencies, clearSharedCurrencies]);

  useEffect(() => {
    if (
      !hadUrlSharedRef.current &&
      externalSharedCurrencies &&
      externalSharedCurrencies.length > 0 &&
      appliedExternalRef.current !== externalSharedCurrencies
    ) {
      appliedExternalRef.current = externalSharedCurrencies;
      provideTempCurrencies(
        externalSharedCurrencies.map(({ code, amount }) => ({ currency: code, amount: amount ?? 0 })),
      );
    }
  }, [externalSharedCurrencies, provideTempCurrencies]);

  const [preset, setPreset] = usePreset();

  const onCreatePreset = (presetId: string) => {
    if (isTempCurrencyMode) {
      applyTempCurrencies({ converterId: presetId });
    }
    setPreset(presetId);
  };

  const onSelectPreset = (presetId?: string) => {
    if (isTempCurrencyMode) {
      clearTempCurrencies({ converterId: presetId ?? preset });
    }

    if (presetId !== undefined) {
      setPreset(presetId);
    }
  };

  const onDeletePreset = (presetId: string) => {
    onConverterDeleted({ converterId: presetId });
  };

  const presetToShow = isTempCurrencyMode ? undefined : preset;

  return (
    <div className={className}>
      <PresetManager
        activePresetId={presetToShow}
        onCreatePreset={onCreatePreset}
        onSelectPreset={onSelectPreset}
        onDeletePreset={onDeletePreset}
        formForced={isTempCurrencyMode}
        className="mb-3 w-full"
      />
      <CurrenciesConverter className="w-full" id={presetToShow} />
      {isTempCurrencyMode ? (
        <Button
          variant="destructive"
          size="lg"
          aria-label="Reset shared currencies"
          title="Reset shared currencies"
          className="mt-3 w-full cursor-pointer"
          onClick={() => clearTempCurrencies({ converterId: preset })}
        >
          <ListRestart />
          Reset shared currencies
        </Button>
      ) : (
        <Share className="mt-3 w-full" onCustomShare={onCustomShare} />
      )}
    </div>
  );
};

function Share({
  className,
  onCustomShare,
}: {
  className?: string;
  onCustomShare?: CustomShareHandler;
}) {
  const rawCurrencies = useCurrentCurrencies();

  const currencies = rawCurrencies?.map(({ currency, amount }, idx) => {
    if (idx === 0) return { code: currency, amount };
    return { code: currency };
  }) ?? [];

  return (
    <ShareCurrenciesButton
      currencies={currencies}
      size="lg"
      className={className}
      onCustomShare={onCustomShare}
    />
  );
}
