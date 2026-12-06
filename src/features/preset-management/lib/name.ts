export const clearName = (name: string): string => {
  return name.trim().replace(/\s+/g, ' ');
};

export const validatePresetName = (
  rawName: string,
  presets: Array<{ id: string; name: string }>,
  editingId?: string,
): { ok: true; name: string } | { ok: false; error: string } => {
  const name = clearName(rawName);
  if (!name) {
    return { ok: false, error: 'Enter a preset name.' };
  }
  if (presets.some((preset) => preset.id !== editingId && preset.name === name)) {
    return { ok: false, error: 'Name already in use.' };
  }
  return { ok: true, name };
};
