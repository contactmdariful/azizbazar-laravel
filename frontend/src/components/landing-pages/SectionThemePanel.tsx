// The page-level Theme panel: shown in the Settings sidebar whenever nothing on the canvas is
// selected (there's nothing else useful to show there in that state). Edits the colour tokens,
// font and corner radius every widget on the page inherits via CSS variables (see
// SectionPageRenderer's `vars`/`vt`) -- not a per-widget setting, so it has no place in
// SectionInspector.tsx.
import type { SectionTheme } from './sectionModel';

export interface SectionThemePanelProps {
  theme: SectionTheme;
  onChange: (patch: Partial<SectionTheme>) => void;
}

const COLOR_TOKENS: { key: keyof SectionTheme; label: string }[] = [
  { key: 'bg', label: 'Page background' },
  { key: 'surface', label: 'Card / surface background' },
  { key: 'text', label: 'Text' },
  { key: 'muted', label: 'Muted text' },
  { key: 'accent', label: 'Accent (buttons, highlights)' },
  { key: 'accentText', label: 'Text on accent' },
  { key: 'deep', label: 'Deep accent (hover, borders)' },
];

const FONT_OPTIONS: { value: SectionTheme['font']; label: string }[] = [
  { value: 'hind', label: 'Hind Siliguri' },
  { value: 'anek', label: 'Anek Bangla' },
  { value: 'tiro', label: 'Tiro Bangla' },
  { value: 'galada', label: 'Galada' },
  { value: 'mina', label: 'Mina' },
  { value: 'sans', label: 'Sans-serif' },
  { value: 'serif', label: 'Serif' },
  { value: 'display', label: 'Display' },
];

export default function SectionThemePanel({ theme, onChange }: SectionThemePanelProps) {
  return (
    <>
      <p className="mt-0 text-xs text-muted-foreground">Page-wide colours, font and corner radius. Select something on the canvas to edit its own settings instead.</p>
      {COLOR_TOKENS.map(({ key, label: l }) => (
        <div key={key} className="mb-2 flex items-center justify-between gap-2">
          <span className="text-xs text-foreground/80">{l}</span>
          <input
            type="color"
            className="h-7 w-9 cursor-pointer rounded-md border border-input p-0"
            value={theme[key] as string}
            onChange={(e) => onChange({ [key]: e.target.value } as Partial<SectionTheme>)}
          />
        </div>
      ))}
      <label className="mb-2.5 mt-3 block">
        <div className="mb-1 text-xs font-semibold text-foreground/80">Font</div>
        <select
          className="w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm"
          value={theme.font}
          onChange={(e) => onChange({ font: e.target.value as SectionTheme['font'] })}
        >
          {FONT_OPTIONS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
        </select>
      </label>
      <label className="block">
        <div className="mb-1 text-xs font-semibold text-foreground/80">Corner radius (px)</div>
        <input
          type="number"
          className="w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm"
          min={0}
          value={theme.radius}
          onChange={(e) => onChange({ radius: e.target.value === '' ? 0 : Number(e.target.value) })}
        />
      </label>
    </>
  );
}
