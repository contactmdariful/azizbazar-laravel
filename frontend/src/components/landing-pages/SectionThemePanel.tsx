// The page-level Theme panel: shown in the Settings sidebar whenever nothing on the canvas is
// selected (there's nothing else useful to show there in that state). Edits the colour tokens,
// font and corner radius every widget on the page inherits via CSS variables (see
// SectionPageRenderer's `vars`/`vt`) -- not a per-widget setting, so it has no place in
// SectionInspector.tsx.
import type { CSSProperties } from 'react';
import type { SectionTheme } from './sectionModel';

export interface SectionThemePanelProps {
  theme: SectionTheme;
  onChange: (patch: Partial<SectionTheme>) => void;
}

const row: CSSProperties = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 };
const swatch: CSSProperties = { width: 36, height: 28, border: '1px solid #d1d5db', borderRadius: 6, padding: 0, cursor: 'pointer' };
const label: CSSProperties = { fontSize: 12, color: '#374151' };
const input: CSSProperties = { width: '100%', padding: '6px 8px', border: '1px solid #d1d5db', borderRadius: 6, fontSize: 13, fontFamily: 'inherit' };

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
      <p style={{ fontSize: 12, color: '#6b7280', marginTop: 0 }}>Page-wide colours, font and corner radius. Select something on the canvas to edit its own settings instead.</p>
      {COLOR_TOKENS.map(({ key, label: l }) => (
        <div key={key} style={row}>
          <span style={label}>{l}</span>
          <input type="color" style={swatch} value={theme[key] as string} onChange={(e) => onChange({ [key]: e.target.value } as Partial<SectionTheme>)} />
        </div>
      ))}
      <label style={{ display: 'block', marginTop: 12, marginBottom: 10 }}>
        <div style={{ ...label, marginBottom: 4, fontWeight: 600 }}>Font</div>
        <select style={input} value={theme.font} onChange={(e) => onChange({ font: e.target.value as SectionTheme['font'] })}>
          {FONT_OPTIONS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
        </select>
      </label>
      <label style={{ display: 'block' }}>
        <div style={{ ...label, marginBottom: 4, fontWeight: 600 }}>Corner radius (px)</div>
        <input type="number" style={input} min={0} value={theme.radius} onChange={(e) => onChange({ radius: e.target.value === '' ? 0 : Number(e.target.value) })} />
      </label>
    </>
  );
}
