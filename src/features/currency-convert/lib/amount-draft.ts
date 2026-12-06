export type AmountDraft = {
  text: string;
  basePropValue: number;
  parsed: number;
};

export const createClearedDraft = (value: number): AmountDraft => ({
  text: '',
  basePropValue: value,
  parsed: 0,
});

export const resolveDraftOnFocus = (
  prev: AmountDraft | null,
  value: number,
  format: (value: number) => string,
): AmountDraft => {
  if (prev !== null && prev.basePropValue === value) {
    return prev;
  }

  return {
    text: format(value),
    basePropValue: value,
    parsed: value,
  };
};

export const resolveDraftOnBlur = (
  draft: AmountDraft | null,
  value: number,
): AmountDraft | null => {
  if (draft?.basePropValue !== value || draft.parsed === value) {
    return null;
  }

  return draft;
};

export const resolveDraftOnPropSync = (
  draft: AmountDraft | null,
  focused: boolean,
  value: number,
): AmountDraft | null => {
  if (!focused && draft !== null && draft.basePropValue !== value) {
    return null;
  }

  return draft;
};

export const getAmountDisplayValue = ({
  draft,
  focused,
  value,
  format,
}: {
  draft: AmountDraft | null;
  focused: boolean;
  value: number;
  format: (value: number) => string;
}): string => {
  if (focused) {
    return draft?.text ?? format(value);
  }

  const hasPendingDraft = draft !== null && draft.basePropValue === value;
  return format(hasPendingDraft ? draft.parsed : value);
};
