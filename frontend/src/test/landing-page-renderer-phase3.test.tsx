import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LandingPageRenderer, type LandingPageEditHooks } from '@/components/landing-pages/LandingPageRenderer';
import { defaultBlock, defaultPropsFor, BLOCK_GROUPS, type Block } from '@/components/landing-pages/types';

// Phase 3 (স্পেক-ড্রিভেন সম্পূর্ণীকরণ, ধাপ ৩ — রেন্ডারার): LandingPageRenderer was already the
// single component shared by the public page and the admin builder's live-preview panel; this
// pass added optional edit-mode hooks (selection/inline-edit/drag), a lightbox, a popup-offer
// widget, honest (non-fake) countdown modes, and lightweight entrance/hover/parallax motion --
// all additive, so every existing call site (no `edit` prop) renders exactly as before.

afterEach(cleanup);

const allTypes = BLOCK_GROUPS.flatMap((g) => g.types);

function makeEditHooks(overrides: Partial<LandingPageEditHooks> = {}): LandingPageEditHooks {
  return {
    selectedId: null,
    onSelect: vi.fn(),
    onAction: vi.fn(),
    onTextChange: vi.fn(),
    dragId: null,
    onDragStart: vi.fn(),
    onDragEnd: vi.fn(),
    onDropBefore: vi.fn(),
    ...overrides,
  };
}

describe('LandingPageRenderer — every widget renders cleanly in both modes', () => {
  it.each(allTypes)('%s renders without throwing in public mode (no edit hooks)', (type) => {
    const block = defaultBlock(type);
    expect(() =>
      render(<LandingPageRenderer tree={[block]} products={[]} comboPrice={null} slug="preview" />),
    ).not.toThrow();
  });

  it.each(allTypes)('%s renders without throwing in editor mode (edit hooks present)', (type) => {
    const block = defaultBlock(type);
    const edit = makeEditHooks();
    expect(() =>
      render(<LandingPageRenderer tree={[block]} products={[]} comboPrice={null} slug="preview" edit={edit} />),
    ).not.toThrow();
  });
});

describe('Edit-mode hooks — selection, inline text edit, drag', () => {
  it('clicking a block selects it via onSelect, and clicking empty canvas deselects', () => {
    const edit = makeEditHooks();
    const block = defaultBlock('text');
    const { container } = render(
      <LandingPageRenderer tree={[block]} products={[]} comboPrice={null} slug="preview" edit={edit} />,
    );
    const wrapper = container.querySelector(`#lpblk-${block.id}`)!;
    fireEvent.click(wrapper);
    expect(edit.onSelect).toHaveBeenCalledWith(block.id);

    const root = container.querySelector('.lp-root')!;
    fireEvent.click(root);
    expect(edit.onSelect).toHaveBeenLastCalledWith(null);
  });

  // Bug fix (reported vs. Zabely): clicking a composite block's own inline text -- not just its
  // background/padding -- must also select the block, so the floating toolbar and Settings panel
  // open together with the text cursor. Covers Hero (a composite block with several EditableText
  // fields) specifically, since that's the block the bug was reported on, plus a couple of other
  // EditableText-using block types to confirm the fix isn't Hero-specific.
  it.each(['hero', 'text', 'button', 'testimonial'] as const)(
    'clicking directly on inline-editable text inside a %s block also selects it (not just its background)',
    (type) => {
      const block = defaultBlock(type);
      const edit = makeEditHooks();
      const { container } = render(
        <LandingPageRenderer tree={[block]} products={[]} comboPrice={null} slug="preview" edit={edit} />,
      );
      const editable = container.querySelector(`#lpblk-${block.id} [contenteditable="true"]`) as HTMLElement;
      expect(editable).toBeTruthy();
      fireEvent.click(editable);
      expect(edit.onSelect).toHaveBeenCalledWith(block.id);
    },
  );

  it('shows a floating toolbar (duplicate/delete/move) only for the selected block', () => {
    const block = defaultBlock('text');
    const editUnselected = makeEditHooks({ selectedId: null });
    const { container: c1 } = render(
      <LandingPageRenderer tree={[block]} products={[]} comboPrice={null} slug="preview" edit={editUnselected} />,
    );
    expect(c1.querySelector(`#lpblk-${block.id}`)?.querySelector('button[title="Delete"]')).toBeNull();
    cleanup();

    const editSelected = makeEditHooks({ selectedId: block.id });
    const { container: c2 } = render(
      <LandingPageRenderer tree={[block]} products={[]} comboPrice={null} slug="preview" edit={editSelected} />,
    );
    const deleteBtn = c2.querySelector(`#lpblk-${block.id}`)?.querySelector('button[title="Delete"]') as HTMLElement;
    expect(deleteBtn).toBeTruthy();
    fireEvent.click(deleteBtn);
    expect(editSelected.onAction).toHaveBeenCalledWith(block.id, 'delete');
  });

  it('editing inline text commits on blur via onTextChange, not per-keystroke', () => {
    const block = { ...defaultBlock('button'), props: { ...defaultPropsFor('button'), text: 'অর্ডার করুন' } };
    const edit = makeEditHooks();
    const { container } = render(
      <LandingPageRenderer tree={[block]} products={[]} comboPrice={null} slug="preview" edit={edit} />,
    );
    const editable = container.querySelector(`#lpblk-${block.id} [contenteditable="true"]`) as HTMLElement;
    expect(editable).toBeTruthy();
    editable.textContent = 'নতুন লেখা';
    fireEvent.input(editable);
    expect(edit.onTextChange).not.toHaveBeenCalled(); // no commit mid-edit
    fireEvent.blur(editable);
    expect(edit.onTextChange).toHaveBeenCalledWith(block.id, 'text', 'নতুন লেখা');
  });

  it('a block with no edit hooks renders plain (inert) text, not contentEditable', () => {
    const block = { ...defaultBlock('button'), props: { ...defaultPropsFor('button'), text: 'অর্ডার করুন' } };
    const { container } = render(<LandingPageRenderer tree={[block]} products={[]} comboPrice={null} slug="preview" />);
    expect(container.querySelector('[contenteditable="true"]')).toBeNull();
    expect(container.textContent).toContain('অর্ডার করুন');
  });

  it('drag start/end/drop report through onDragStart/onDragEnd/onDropBefore', () => {
    const a: Block = { ...defaultBlock('text'), id: 'blk-a' };
    const b: Block = { ...defaultBlock('text'), id: 'blk-b' };
    const edit = makeEditHooks();
    const { container } = render(
      <LandingPageRenderer tree={[a, b]} products={[]} comboPrice={null} slug="preview" edit={edit} />,
    );
    const wrapA = container.querySelector('#lpblk-blk-a')!;
    const wrapB = container.querySelector('#lpblk-blk-b')!;
    fireEvent.dragStart(wrapA);
    expect(edit.onDragStart).toHaveBeenCalledWith('blk-a');
    fireEvent.drop(wrapB);
    expect(edit.onDropBefore).toHaveBeenCalledWith('blk-b');
    fireEvent.dragEnd(wrapA);
    expect(edit.onDragEnd).toHaveBeenCalled();
  });
});

// Phase 5 (admin editor canvas rewrite): extends the edit hooks with `dragActive` (true for ANY
// drag in progress, including a new block type dragged in from the Add-block palette, which has no
// block id yet) and `onDropAtEnd` (drop target at the end of a specific column/tab's own block
// list -- needed because an empty column, or a drop past its last block, has no existing block id
// for onDropBefore to target). Both are additive/optional; every Phase 3 behaviour above still
// passes unchanged with neither set.
describe('Edit-mode hooks — Phase 5 nested drop-at-end + palette-drag highlighting', () => {
  it('renders an onDropAtEnd drop zone inside each column of a columns block, and reports drops through it', () => {
    const inner = { ...defaultBlock('text'), id: 'inner-1' };
    const cols = { ...defaultBlock('columns'), id: 'cols-1', props: { count: 2, columns: [{ blocks: [inner] }, { blocks: [] }] } };
    const edit = makeEditHooks({ onDropAtEnd: vi.fn() });
    const { container } = render(
      <LandingPageRenderer tree={[cols]} products={[]} comboPrice={null} slug="preview" edit={edit} />,
    );
    const dropZones = container.querySelectorAll('[data-lp-drop-end="true"]');
    // One drop-at-end zone per column (2 columns here).
    expect(dropZones.length).toBe(2);
    fireEvent.drop(dropZones[1]);
    expect(edit.onDropAtEnd).toHaveBeenCalledWith('cols-1', 'columns', 1);
  });

  it('renders no drop-at-end zone when onDropAtEnd is not provided (back-compat)', () => {
    const cols = { ...defaultBlock('columns'), id: 'cols-1', props: { count: 2, columns: [{ blocks: [] }, { blocks: [] }] } };
    const edit = makeEditHooks(); // no onDropAtEnd
    const { container } = render(
      <LandingPageRenderer tree={[cols]} products={[]} comboPrice={null} slug="preview" edit={edit} />,
    );
    expect(container.querySelectorAll('[data-lp-drop-end="true"]').length).toBe(0);
  });

  it('accepts a drop on an existing block when dragActive is true even with no dragId yet (palette drag)', () => {
    const a: Block = { ...defaultBlock('text'), id: 'blk-a' };
    const edit = makeEditHooks({ dragActive: true }); // simulates dragging a new type in, before any drop
    const { container } = render(
      <LandingPageRenderer tree={[a]} products={[]} comboPrice={null} slug="preview" edit={edit} />,
    );
    const wrapA = container.querySelector('#lpblk-blk-a')!;
    const evt = fireEvent.dragOver(wrapA);
    // jsdom's fireEvent returns false when preventDefault() was called -- confirms the drop target accepted it.
    expect(evt).toBe(false);
  });
});

describe('Countdown — honest wall-clock modes vs legacy per-visitor mode', () => {
  function readClock(container: HTMLElement) {
    const bnToAscii = (s: string) => s.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)));
    const spans = container.querySelectorAll('.font-mono span');
    const [h, m, s] = Array.from(spans).map((el) => Number(bnToAscii(el.textContent || '')));
    return { h, m, s };
  }

  it('"deadline" mode counts down to a fixed absolute instant, same for everyone', () => {
    const deadlineAt = new Date(Date.now() + 3 * 3600 * 1000).toISOString(); // 3h from now
    const block = { ...defaultBlock('countdown'), props: { mode: 'deadline', deadlineAt, label: '' } };
    const { container } = render(<LandingPageRenderer tree={[block]} products={[]} comboPrice={null} slug="preview" />);
    const { h } = readClock(container);
    expect(h).toBeGreaterThanOrEqual(2);
    expect(h).toBeLessThanOrEqual(3);
  });

  it('"daily" mode counts down to the next occurrence of a clock time, resetting daily', () => {
    const block = {
      ...defaultBlock('countdown'),
      props: { mode: 'daily', dailyEndHour: 23, dailyEndMinute: 59, label: '' },
    };
    const { container } = render(<LandingPageRenderer tree={[block]} products={[]} comboPrice={null} slug="preview" />);
    const { h, m, s } = readClock(container);
    expect(h).toBeGreaterThanOrEqual(0);
    expect(h).toBeLessThanOrEqual(23);
    expect(m).toBeGreaterThanOrEqual(0);
    expect(s).toBeGreaterThanOrEqual(0);
  });

  it('legacy "session" mode (no mode field — pre-Phase-3 saved pages) is unchanged', () => {
    const block = { ...defaultBlock('countdown'), props: { minutes: 45, label: '' } };
    const { container } = render(<LandingPageRenderer tree={[block]} products={[]} comboPrice={null} slug="preview" />);
    const { h, m } = readClock(container);
    expect(h).toBe(0);
    expect(m).toBe(45);
  });
});

describe('Lightbox — opened from an image, navigable, closable', () => {
  it('clicking an image opens the lightbox; arrows/Escape work; closing removes it', () => {
    const block = { ...defaultBlock('gallery'), props: { images: ['/a.jpg', '/b.jpg', '/c.jpg'] } };
    const { container } = render(<LandingPageRenderer tree={[block]} products={[]} comboPrice={null} slug="preview" />);
    expect(screen.queryByRole('dialog')).toBeNull();

    const mainImg = container.querySelector('img') as HTMLElement;
    fireEvent.click(mainImg);
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByText('1/3')).toBeTruthy();

    fireEvent.click(screen.getByLabelText('Next'));
    expect(screen.getByText('2/3')).toBeTruthy();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('Popup offer — trigger-gated, dismissible, hidden in editor mode', () => {
  it('does not render in editor mode (shows an editor-only placeholder instead)', () => {
    const block = { ...defaultBlock('popupoffer'), props: defaultPropsFor('popupoffer') };
    const edit = makeEditHooks();
    const { container } = render(
      <LandingPageRenderer tree={[block]} products={[]} comboPrice={null} slug="preview" edit={edit} />,
    );
    expect(container.querySelector('[role="dialog"]')).toBeNull();
  });

  it('is not shown immediately on a delay trigger (waits for the delay)', () => {
    const block = { ...defaultBlock('popupoffer'), props: { ...defaultPropsFor('popupoffer'), trigger: 'delay', delaySec: 8 } };
    render(<LandingPageRenderer tree={[block]} products={[]} comboPrice={null} slug="preview" />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('Motion — hover/parallax CSS is scoped to hover-capable pointers only', () => {
  it('generates a `@media (hover:hover)` rule for hoverEffect, never an unscoped one', () => {
    const block: Block = {
      ...defaultBlock('button'),
      style: { base: { hoverEffect: 'lift' } },
    };
    const { container } = render(<LandingPageRenderer tree={[block]} products={[]} comboPrice={null} slug="preview" />);
    const css = Array.from(container.querySelectorAll('style')).map((s) => s.textContent).join('\n');
    expect(css).toContain('@media (hover:hover)');
  });
});
