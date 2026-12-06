import { toast } from 'sonner';

import { checkClipboardSupport, copyToClipboard } from '@/shared/lib/clipboard';

export const useCopy = () => {
  const canCopy = checkClipboardSupport();

  const copy = async (textToCopy: string): Promise<boolean> => {
    if (!canCopy) {
      toast.error('Clipboard not available.');
      return false;
    }

    try {
      await copyToClipboard(textToCopy);
      toast.info(`Copied: ${textToCopy}`);
      return true;
    } catch (error: unknown) {
      console.error('Failed to copy:', error);
      toast.error('Could not copy.');
      return false;
    }
  };

  return { canCopy, copy } as const;
};
