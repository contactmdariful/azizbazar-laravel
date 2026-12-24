import { describe, it, expect, afterEach, vi } from 'vitest';
import { renderHook, cleanup, waitFor } from '@testing-library/react';
import { useRadixBodyPointerEventsFix } from '@/hooks/useRadixBodyPointerEventsFix';

// Regression test for the recurring "sidebar freezes" bug: Radix leaves
// `document.body.style.pointerEvents = "none"` stuck after nested dialogs/selects/menus close
// out of order. The hook should notice and clear it once nothing is actually open anymore,
// whichever of Dialog/AlertDialog/Select/DropdownMenu it was that left the stuck state behind.

describe('useRadixBodyPointerEventsFix', () => {
  afterEach(() => {
    cleanup();
    document.body.style.pointerEvents = '';
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  it('clears a stuck body pointer-events:none once no overlay is actually open', async () => {
    renderHook(() => useRadixBodyPointerEventsFix());

    // Simulate the bug: an overlay's close cleanup left the lock on body with nothing open.
    document.body.style.pointerEvents = 'none';

    await waitFor(() => expect(document.body.style.pointerEvents).toBe(''));
  });

  it('does not clear pointer-events while a dialog is genuinely open', async () => {
    renderHook(() => useRadixBodyPointerEventsFix());

    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('data-state', 'open');
    document.body.appendChild(dialog);
    document.body.style.pointerEvents = 'none';

    // Give the observer/interval a chance to run; it must NOT clear while the dialog is open.
    await new Promise((r) => setTimeout(r, 250));
    expect(document.body.style.pointerEvents).toBe('none');

    dialog.remove();
    await waitFor(() => expect(document.body.style.pointerEvents).toBe(''));
  });

  it('does not clear pointer-events while a dropdown/select menu (popper content) is open', async () => {
    renderHook(() => useRadixBodyPointerEventsFix());

    const menu = document.createElement('div');
    menu.setAttribute('data-radix-popper-content-wrapper', '');
    document.body.appendChild(menu);
    document.body.style.pointerEvents = 'none';

    await new Promise((r) => setTimeout(r, 250));
    expect(document.body.style.pointerEvents).toBe('none');

    menu.remove();
    await waitFor(() => expect(document.body.style.pointerEvents).toBe(''));
  });
});
