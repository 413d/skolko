const hasAsyncClipboard = (): boolean => {
  if (typeof navigator === 'undefined' || !('clipboard' in navigator)) {
    return false;
  }
  const clipboard = navigator.clipboard as Partial<Clipboard> | undefined;
  return typeof clipboard?.writeText === 'function';
};

const hasExecCommandCopy = (): boolean => (
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- legacy fallback when navigator.clipboard is unavailable
  typeof document !== 'undefined' && typeof document.execCommand === 'function'
);

const copyViaExecCommand = (text: string): boolean => {
  if (!hasExecCommandCopy()) return false;
  const body = document.body as HTMLElement | null;
  if (!body) return false;

  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.readOnly = true;
  textarea.setAttribute('aria-hidden', 'true');
  textarea.style.position = 'fixed';
  textarea.style.top = '0';
  textarea.style.left = '-9999px';
  textarea.style.opacity = '0';

  body.appendChild(textarea);
  try {
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    // eslint-disable-next-line @typescript-eslint/no-deprecated -- legacy fallback when navigator.clipboard is unavailable
    return document.execCommand('copy');
  } finally {
    textarea.remove();
  }
};

export const checkClipboardSupport = () => hasAsyncClipboard() || hasExecCommandCopy();

export const copyToClipboard = async (text: string): Promise<void> => {
  if (hasAsyncClipboard()) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Fall back to execCommand when async Clipboard API is blocked.
    }
  }

  if (copyViaExecCommand(text)) {
    return;
  }

  throw new Error('Clipboard is not supported.');
};
