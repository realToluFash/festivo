import { Glyph } from '../../../components/Glyph.tsx';

interface StationOption {
  value: string;
  label: string;
}

/** A native select drawn as the demo's box; `groups` follow `options`, each an optgroup. */
export function StationSelect({
  id,
  value,
  shown,
  options,
  groups = [],
  label,
  describedBy,
  wrong = false,
  dense = false,
  onChange,
}: {
  id: string;
  value: string;
  shown: string;
  options: readonly StationOption[];
  groups?: readonly { label: string; options: readonly StationOption[] }[];
  label?: string;
  describedBy?: string;
  wrong?: boolean;
  dense?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <div
      className={['desk-box gs-select sn-select', dense && 'is-dense', wrong && 'is-wrong']
        .filter(Boolean)
        .join(' ')}
    >
      <span aria-hidden="true">{shown}</span>
      <Glyph name="chevdown" size={15} weight={2.4} />
      <select
        id={id}
        value={value}
        aria-label={label}
        aria-invalid={wrong || undefined}
        aria-describedby={describedBy}
        onChange={(change) => onChange(change.target.value)}
      >
        {options.map((one) => (
          <option key={one.value} value={one.value}>
            {one.label}
          </option>
        ))}
        {groups.map((group) => (
          <optgroup key={group.label} label={group.label}>
            {group.options.map((one) => (
              <option key={one.value} value={one.value}>
                {one.label}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </div>
  );
}
