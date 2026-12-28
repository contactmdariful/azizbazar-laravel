import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CopyOrderId from '@/components/CopyOrderId';

describe('CopyOrderId', () => {
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it('copies the order ID without opening the row around it', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const row = vi.fn();
    render(<div onClick={row}><CopyOrderId value="RS-482913" /></div>);
    fireEvent.click(screen.getByRole('button', { name: 'Copy order ID RS-482913' }));
    expect(writeText).toHaveBeenCalledWith('RS-482913');
    expect(row).not.toHaveBeenCalled();
  });
});
