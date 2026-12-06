import type { FC } from 'react';
import { Share } from 'lucide-react';
import { toast } from 'sonner';

import { appConfig } from '@/shared/config';
import { trackEvent } from '@/shared/lib/analytics';
import { copyToClipboard } from '@/shared/lib/clipboard';
import { Button } from '@/shared/ui';

import { executeShareCurrencies, type CustomShareHandler } from '../model';
import type { SharedCurrency } from '../types';

type Props = {
  currencies: SharedCurrency[];
  size?: 'icon' | 'default' | 'lg';
  className?: string;
  onCustomShare?: CustomShareHandler;
};

export const ShareCurrenciesButton: FC<Props> = ({
  currencies,
  size = 'icon',
  className,
  onCustomShare,
}) => {
  if (currencies.length === 0) return null;

  const handleShare = async () => {
    const nativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'
      ? (data: ShareData) => navigator.share(data)
      : undefined;

    await executeShareCurrencies({
      currencies,
      title: appConfig.title,
      onCustomShare,
      nativeShare,
      copy: copyToClipboard,
      onCopied: (summary) => {
        toast.success('Link copied', {
          description: summary || undefined,
          duration: 3000,
          dismissible: true,
        });
      },
      onError: (error) => {
        console.error('Error sharing currencies:', error);
        toast.error('Could not share currencies.');
      },
      onSuccess: () => {
        // analytics: trackEvent — no Effector unit
        trackEvent('currencies_shared');
      },
    });
  };

  return (
    <Button
      variant={size === 'icon' ? 'outline' : 'secondary'}
      size={size}
      aria-label="Share currencies"
      title="Share currencies"
      className={className}
      onClick={() => void handleShare()}
    >
      <Share />
      {size !== 'icon' && <span>Share {size === 'lg' && 'currencies'}</span>}
    </Button>
  );
};
