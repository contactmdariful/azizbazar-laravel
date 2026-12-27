import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

vi.mock('@/hooks/useSettings', () => ({ useSiteInfo: () => ({ data: { name_en: 'Aziz Bazar' } }) }));
import DeveloperDocs from '@/pages/DeveloperDocs';

describe('Reseller API documentation page', () => {
  it('documents every endpoint the backend spec lists', () => {
    (globalThis as any).IntersectionObserver = class { observe() {} disconnect() {} };
    render(<DeveloperDocs />);
    expect(screen.getByRole('heading', { name: 'Aziz Bazar Reseller API' })).toBeInTheDocument();
    const spec = JSON.parse(readFileSync(resolve(__dirname, '../../../backend/resources/openapi/reseller-v1.json'), 'utf8'));
    const shown = Array.from(document.querySelectorAll('main .font-mono.text-sm span.break-all')).map((e) => e.textContent);
    for (const path of Object.keys(spec.paths).filter((p) => !p.startsWith('/webhook'))) {
      expect(shown, path).toContain(path);
    }
    expect(screen.getAllByText(/X-AzizBazar-Signature/).length).toBeGreaterThan(0);
  });

  it('ships the WordPress plugin download', () => {
    const zip = readFileSync(resolve(__dirname, '../../public/downloads/azizbazar-reseller-sync.zip'));
    expect(zip.subarray(0, 2).toString()).toBe('PK');
  });
});
