import { useState, type FC, type SubmitEvent } from 'react';
import { toast } from 'sonner';
import { CircleX, Save } from 'lucide-react';

import { Input, Button, cn } from '@/shared/ui';

import { $presets } from '../model/presets';
import { validatePresetName } from '../lib/name';
import { useUnit } from 'effector-react';

export const PresetForm: FC<{
  id?: string,
  className?: string,
  autoFocus?: boolean,
  onClose?: () => void,
  onSubmit: (name: string) => void,
}> = ({ id, className, autoFocus = true, onClose, onSubmit }) => {
  const presets = useUnit($presets);

  const presetName = id && presets.find(p => p.id === id)?.name;
  const [name, setName] = useState(presetName ?? '');

  const handleSubmit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();

    const result = validatePresetName(name, presets, id);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    onSubmit(result.name);
  };

  return (
    <form
      className={cn('flex items-center gap-2', className)}
      onSubmit={handleSubmit}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && typeof onClose === 'function') {
          e.preventDefault();
          onClose();
        }
      }}
    >
      <Input
        autoFocus={autoFocus}
        aria-label="Preset name"
        placeholder="Preset name"
        value={name}
        onChange={e => setName(e.target.value)}
      />
      <Button
        type="submit"
        size="icon"
        variant="default"
        aria-label="Save preset"
        title="Save preset"
        className="shrink-0 cursor-pointer"
      >
        <Save />
      </Button>
      {typeof onClose === 'function' && (
        <Button
          type="button"
          size="icon"
          variant="outline"
          aria-label="Cancel"
          title="Cancel"
          onClick={onClose}
          className="shrink-0 cursor-pointer"
        >
          <CircleX />
        </Button>
      )}
    </form>
  );
};
