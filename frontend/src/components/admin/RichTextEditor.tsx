import { useRef, useEffect, useCallback, useState } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import {
  Bold, Italic, Underline, Heading2, Heading3, List, ListOrdered, Redo, Undo, Code, FileCode2,
  Link2, Unlink, Image as ImageIcon, Palette, Highlighter, AlignLeft, AlignCenter, AlignRight,
  Code2, Pencil, Loader2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { isImageSizeOk } from '@/lib/file-size';
import { sanitizeDescriptionHtml } from '@/lib/richDescriptionSanitize';

const DESCRIPTION_IMAGE_BUCKET = 'product-description-images';

interface RichTextEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}

const BRAND_COLORS = ['#EC6A13', '#181E39', '#111827', '#4B5563', '#DC2626', '#16A34A', '#2563EB', '#7C3AED'];
const HIGHLIGHT_COLORS = ['#FEF08A', '#FED7AA', '#FECACA', '#BBF7D0', '#BFDBFE', '#E9D5FF'];

function Swatches({ colors, onPick, onClear, clearLabel }: {
  colors: string[]; onPick: (c: string) => void; onClear: () => void; clearLabel: string;
}) {
  const [custom, setCustom] = useState('#EC6A13');
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-6 gap-1.5">
        {colors.map((c) => (
          <button key={c} type="button" title={c} onMouseDown={(e) => e.preventDefault()} onClick={() => onPick(c)}
            className="h-6 w-6 rounded border border-border" style={{ backgroundColor: c }} />
        ))}
      </div>
      <div className="flex items-center gap-2">
        <input type="color" value={custom} onChange={(e) => setCustom(e.target.value)}
          className="h-8 w-10 cursor-pointer rounded border border-border bg-transparent" aria-label="Custom color" />
        <Button type="button" size="sm" variant="outline" onMouseDown={(e) => e.preventDefault()} onClick={() => onPick(custom)}>Apply</Button>
        <Button type="button" size="sm" variant="ghost" onMouseDown={(e) => e.preventDefault()} onClick={onClear}>{clearLabel}</Button>
      </div>
    </div>
  );
}

const RichTextEditor = ({ value, onChange, placeholder = 'Write description...', className }: RichTextEditorProps) => {
  const editorRef = useRef<HTMLDivElement>(null);
  const isInternalChange = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [mode, setMode] = useState<'edit' | 'html'>('edit');
  const [code, setCode] = useState('');
  const [selectedImg, setSelectedImg] = useState<HTMLImageElement | null>(null);

  // Set initial content
  useEffect(() => {
    if (editorRef.current && !isInternalChange.current) {
      if (editorRef.current.innerHTML !== value) {
        editorRef.current.innerHTML = value || '';
      }
    }
  }, [value]);

  const handleInput = useCallback(() => {
    if (editorRef.current) {
      isInternalChange.current = true;
      const html = editorRef.current.innerHTML;
      if (html === '<br>' || html === '<div><br></div>') {
        onChange('');
      } else {
        onChange(html);
      }
      isInternalChange.current = false;
    }
  }, [onChange]);

  const execCommand = (command: string, value?: string) => {
    editorRef.current?.focus();
    document.execCommand(command, false, value);
    handleInput();
  };

  // Paste as sanitized HTML so clipboard content (e.g. pasted from a webpage)
  // can never smuggle a script/style/event-handler into the saved description.
  const handlePaste = useCallback((e: React.ClipboardEvent<HTMLDivElement>) => {
    const html = e.clipboardData.getData('text/html');
    const text = e.clipboardData.getData('text/plain');
    if (!html && !text) return;
    e.preventDefault();
    const clean = html ? sanitizeDescriptionHtml(html) : text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    document.execCommand('insertHTML', false, clean || text);
    handleInput();
  }, [handleInput]);

  const insertInlineCode = () => {
    const editor = editorRef.current;
    if (!editor) return;
    editor.focus();

    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;

    const range = selection.getRangeAt(0);
    const selectedText = range.toString();

    if (selectedText) {
      // Wrap selection in <code>
      const code = document.createElement('code');
      code.className = 'inline-code';
      code.textContent = selectedText;
      range.deleteContents();
      range.insertNode(code);
      // Move cursor after the code element
      range.setStartAfter(code);
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);
    } else {
      // Insert empty code element with placeholder
      const code = document.createElement('code');
      code.className = 'inline-code';
      code.textContent = 'code';
      range.insertNode(code);
      // Select the placeholder text
      range.selectNodeContents(code);
      selection.removeAllRanges();
      selection.addRange(range);
    }
    handleInput();
  };

  const insertCodeBlock = () => {
    const editor = editorRef.current;
    if (!editor) return;
    editor.focus();

    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;

    const range = selection.getRangeAt(0);
    const selectedText = range.toString();

    // Create pre > code structure
    const pre = document.createElement('pre');
    pre.className = 'code-block';
    const code = document.createElement('code');
    code.textContent = selectedText || '// Your code here';
    pre.appendChild(code);

    // Insert a line break after the code block so user can continue typing
    const br = document.createElement('br');

    range.deleteContents();
    range.insertNode(br);
    range.insertNode(pre);

    // Move cursor after the block
    range.setStartAfter(br);
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);

    handleInput();
  };

  const savedRange = useRef<Range | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkText, setLinkText] = useState('');
  const [newTab, setNewTab] = useState(false);
  const [noFollow, setNoFollow] = useState(false);
  const [editingLink, setEditingLink] = useState<HTMLAnchorElement | null>(null);

  const openLinkDialog = () => {
    const sel = window.getSelection();
    const editor = editorRef.current;
    if (!sel || !editor || sel.rangeCount === 0 || !editor.contains(sel.anchorNode)) {
      savedRange.current = null; setEditingLink(null); setLinkUrl(''); setLinkText(''); setNewTab(false); setNoFollow(false);
      return;
    }
    const range = sel.getRangeAt(0);
    savedRange.current = range.cloneRange();
    const node = sel.anchorNode as Node | null;
    const a = (node?.nodeType === 1 ? (node as Element) : node?.parentElement)?.closest('a') as HTMLAnchorElement | null;
    if (a && editor.contains(a)) {
      setEditingLink(a); setLinkUrl(a.getAttribute('href') || ''); setLinkText(a.textContent || '');
      setNewTab(a.target === '_blank'); setNoFollow((a.rel || '').includes('nofollow'));
    } else {
      setEditingLink(null); setLinkUrl(''); setLinkText(range.toString()); setNewTab(false); setNoFollow(false);
    }
  };

  const normalizeUrl = (u: string) => {
    const v = u.trim();
    if (!v) return '';
    if (/^(https?:|mailto:|tel:|\/|#)/i.test(v)) return v;
    return `https://${v}`;
  };

  const applyLink = () => {
    const href = normalizeUrl(linkUrl);
    if (!href || /^javascript:/i.test(href)) return;
    const text = linkText.trim() || href;
    const rel = [newTab && 'noopener noreferrer', noFollow && 'nofollow'].filter(Boolean).join(' ');
    const setAttrs = (a: HTMLAnchorElement) => {
      a.href = href; a.textContent = text;
      if (newTab) a.target = '_blank'; else a.removeAttribute('target');
      if (rel) a.rel = rel; else a.removeAttribute('rel');
    };
    if (editingLink) {
      setAttrs(editingLink);
    } else {
      const editor = editorRef.current!;
      editor.focus();
      const range = savedRange.current;
      const a = document.createElement('a');
      setAttrs(a);
      if (range) {
        range.deleteContents();
        range.insertNode(a);
        const sel = window.getSelection();
        const r = document.createRange(); r.setStartAfter(a); r.collapse(true);
        sel?.removeAllRanges(); sel?.addRange(r);
      } else {
        editor.appendChild(a);
      }
    }
    handleInput();
    setLinkOpen(false);
  };

  const removeLink = () => {
    const a = editingLink;
    if (a?.parentNode) {
      a.replaceWith(document.createTextNode(a.textContent || ''));
      handleInput();
    } else {
      execCommand('unlink');
    }
    setLinkOpen(false);
  };

  // ------------------------------------------------------------ images
  const handleImagePick = () => fileInputRef.current?.click();

  const handleImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Only image files can be uploaded.');
      return;
    }
    if (!isImageSizeOk(file)) return;

    setUploading(true);
    try {
      const fileExt = file.name.split('.').pop();
      const fileName = `${Date.now()}-${Math.random().toString(36).substring(2)}.${fileExt}`;
      const { error: uploadError } = await supabase.storage.from(DESCRIPTION_IMAGE_BUCKET).upload(fileName, file);
      if (uploadError) {
        toast.error('Image upload failed', { description: uploadError.message });
        return;
      }
      const { data } = supabase.storage.from(DESCRIPTION_IMAGE_BUCKET).getPublicUrl(fileName);
      const editor = editorRef.current;
      editor?.focus();
      // Default: centered, full-width -- matches how product images render on the page.
      document.execCommand(
        'insertHTML',
        false,
        `<img src="${data.publicUrl}" alt="" style="max-width:100%;width:100%;height:auto;display:block;margin:0.5em auto;" />`,
      );
      handleInput();
    } catch (err) {
      toast.error('Image upload failed');
    } finally {
      setUploading(false);
    }
  };

  // Track which <img> (if any) is clicked, to show width/align controls for it.
  const handleEditorClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.tagName === 'IMG') setSelectedImg(target as HTMLImageElement);
    else setSelectedImg(null);
  };

  const setImageStyle = (width: '50' | '75' | '100', align: 'left' | 'center' | 'full') => {
    if (!selectedImg) return;
    const widthPct = align === 'full' ? '100' : width;
    const margin = align === 'left' ? '0.5em 0.5em 0.5em 0' : align === 'full' ? '0.5em 0' : '0.5em auto';
    const float = align === 'left' ? 'none' : 'none';
    selectedImg.style.cssText = `max-width:100%;width:${widthPct}%;height:auto;display:block;margin:${margin};${align === 'left' ? 'margin-right:1em;' : ''}`;
    void float;
    handleInput();
  };

  // ------------------------------------------------------------ html mode
  const switchToHtml = () => {
    setCode(editorRef.current?.innerHTML || '');
    setMode('html');
  };
  const switchToEdit = () => {
    const clean = sanitizeDescriptionHtml(code);
    if (editorRef.current) editorRef.current.innerHTML = clean;
    onChange(clean);
    setMode('edit');
  };

  const toolbarButtons = [
    { icon: Bold, command: 'bold', label: 'Bold' },
    { icon: Italic, command: 'italic', label: 'Italic' },
    { icon: Underline, command: 'underline', label: 'Underline' },
    { icon: Heading2, command: 'formatBlock', value: 'h2', label: 'Heading 2' },
    { icon: Heading3, command: 'formatBlock', value: 'h3', label: 'Heading 3' },
    { icon: List, command: 'insertUnorderedList', label: 'Bullet List' },
    { icon: ListOrdered, command: 'insertOrderedList', label: 'Numbered List' },
  ];

  return (
    <div className={cn('border rounded-md overflow-hidden', className)}>
      {/* Toolbar */}
      <div className="flex flex-wrap gap-0.5 p-1.5 border-b bg-muted/50">
        {mode === 'edit' && (<>
          {toolbarButtons.map((btn) => (
            <Button
              key={btn.command + (btn.value || '')}
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 w-8 p-0"
              title={btn.label}
              onMouseDown={(e) => {
                e.preventDefault();
                if (btn.value) {
                  execCommand(btn.command, btn.value);
                } else {
                  execCommand(btn.command);
                }
              }}
            >
              <btn.icon className="h-4 w-4" />
            </Button>
          ))}

          <div className="w-px h-6 bg-border mx-1 self-center" />

          <Popover>
            <PopoverTrigger asChild>
              <Button type="button" variant="ghost" size="sm" className="h-8 w-8 p-0" title="Text color" onMouseDown={(e) => e.preventDefault()}>
                <Palette className="h-4 w-4" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-64" align="start">
              <Swatches colors={BRAND_COLORS} clearLabel="Default"
                onPick={(c) => execCommand('foreColor', c)} onClear={() => execCommand('foreColor', 'inherit')} />
            </PopoverContent>
          </Popover>
          <Popover>
            <PopoverTrigger asChild>
              <Button type="button" variant="ghost" size="sm" className="h-8 w-8 p-0" title="Highlight" onMouseDown={(e) => e.preventDefault()}>
                <Highlighter className="h-4 w-4" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-64" align="start">
              <Swatches colors={HIGHLIGHT_COLORS} clearLabel="None"
                onPick={(c) => execCommand('hiliteColor', c)} onClear={() => execCommand('hiliteColor', 'transparent')} />
            </PopoverContent>
          </Popover>

          <div className="w-px h-6 bg-border mx-1 self-center" />

          <Button type="button" variant="ghost" size="sm" className="h-8 w-8 p-0" title="Align left"
            onMouseDown={(e) => { e.preventDefault(); execCommand('justifyLeft'); }}><AlignLeft className="h-4 w-4" /></Button>
          <Button type="button" variant="ghost" size="sm" className="h-8 w-8 p-0" title="Align center"
            onMouseDown={(e) => { e.preventDefault(); execCommand('justifyCenter'); }}><AlignCenter className="h-4 w-4" /></Button>
          <Button type="button" variant="ghost" size="sm" className="h-8 w-8 p-0" title="Align right"
            onMouseDown={(e) => { e.preventDefault(); execCommand('justifyRight'); }}><AlignRight className="h-4 w-4" /></Button>

          <div className="w-px h-6 bg-border mx-1 self-center" />

          {/* Inline Code Button */}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0"
            title="Inline Code"
            onMouseDown={(e) => {
              e.preventDefault();
              insertInlineCode();
            }}
          >
            <Code className="h-4 w-4" />
          </Button>

          {/* Code Block Button */}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0"
            title="Code Block"
            onMouseDown={(e) => {
              e.preventDefault();
              insertCodeBlock();
            }}
          >
            <FileCode2 className="h-4 w-4" />
          </Button>

          <div className="w-px h-6 bg-border mx-1 self-center" />

          <Popover open={linkOpen} onOpenChange={(o) => { if (o) openLinkDialog(); setLinkOpen(o); }}>
            <PopoverTrigger asChild>
              <Button type="button" variant="ghost" size="sm" className="h-8 w-8 p-0" title="Insert / edit link" onMouseDown={(e) => e.preventDefault()}>
                <Link2 className="h-4 w-4" />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-80 space-y-3" onOpenAutoFocus={(e) => e.preventDefault()}>
              <p className="text-sm font-semibold">{editingLink ? 'Edit link' : 'Insert link'}</p>
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">Link text</label>
                <Input value={linkText} onChange={(e) => setLinkText(e.target.value)} placeholder="e.g. Grinding Machine" />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">URL</label>
                <Input autoFocus value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} placeholder="https://... or /product/slug" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); applyLink(); } }} />
              </div>
              <label className="flex items-center justify-between text-sm">Open in new tab <Switch checked={newTab} onCheckedChange={setNewTab} /></label>
              <label className="flex items-center justify-between text-sm">No-follow (external SEO) <Switch checked={noFollow} onCheckedChange={setNoFollow} /></label>
              <div className="flex justify-between gap-2">
                {editingLink ? <Button type="button" size="sm" variant="outline" onClick={removeLink}><Unlink className="mr-1 h-4 w-4" />Remove</Button> : <span />}
                <Button type="button" size="sm" onClick={applyLink} disabled={!linkUrl.trim()}>{editingLink ? 'Update' : 'Add link'}</Button>
              </div>
            </PopoverContent>
          </Popover>
          <Button type="button" variant="ghost" size="sm" className="h-8 w-8 p-0" title="Remove link" onMouseDown={(e) => { e.preventDefault(); execCommand('unlink'); }}>
            <Unlink className="h-4 w-4" />
          </Button>

          <div className="w-px h-6 bg-border mx-1 self-center" />

          <Button type="button" variant="ghost" size="sm" className="h-8 w-8 p-0" title={uploading ? 'Uploading...' : 'Insert image'}
            disabled={uploading} onMouseDown={(e) => e.preventDefault()} onClick={handleImagePick}>
            {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageIcon className="h-4 w-4" />}
          </Button>

          <div className="w-px h-6 bg-border mx-1 self-center" />

          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0"
            title="Undo"
            onMouseDown={(e) => {
              e.preventDefault();
              execCommand('undo');
            }}
          >
            <Undo className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0"
            title="Redo"
            onMouseDown={(e) => {
              e.preventDefault();
              execCommand('redo');
            }}
          >
            <Redo className="h-4 w-4" />
          </Button>
        </>)}

        <div className="ml-auto flex items-center gap-1">
          <Button type="button" size="sm" variant={mode === 'edit' ? 'secondary' : 'ghost'} className="h-8 px-2"
            onMouseDown={(e) => e.preventDefault()} onClick={() => mode === 'html' && switchToEdit()}>
            <Pencil className="mr-1 h-4 w-4" /> Edit
          </Button>
          <Button type="button" size="sm" variant={mode === 'html' ? 'secondary' : 'ghost'} className="h-8 px-2"
            title="Paste or edit raw HTML" onMouseDown={(e) => e.preventDefault()} onClick={() => mode === 'edit' && switchToHtml()}>
            <Code2 className="mr-1 h-4 w-4" /> HTML
          </Button>
        </div>
      </div>

      {mode === 'edit' && selectedImg && (
        <div className="flex flex-wrap items-center gap-2 border-b bg-muted/40 px-2 py-1.5 text-xs">
          <span className="font-medium">Image:</span>
          <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" onMouseDown={(e) => e.preventDefault()} onClick={() => setImageStyle('50', 'left')}>Left, 50%</Button>
          <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" onMouseDown={(e) => e.preventDefault()} onClick={() => setImageStyle('50', 'center')}>Center, 50%</Button>
          <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" onMouseDown={(e) => e.preventDefault()} onClick={() => setImageStyle('75', 'center')}>Center, 75%</Button>
          <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" onMouseDown={(e) => e.preventDefault()} onClick={() => setImageStyle('100', 'full')}>Full width</Button>
        </div>
      )}

      <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleImageFile} />

      {/* Editor */}
      <div
        ref={editorRef}
        contentEditable
        onInput={handleInput}
        onPaste={handlePaste}
        onClick={handleEditorClick}
        data-placeholder={placeholder}
        className={cn(
          mode !== 'edit' && 'hidden',
          'min-h-[120px] px-3 py-2 text-sm outline-none',
          'prose prose-sm max-w-none [&_a]:text-primary [&_a]:underline',
          '[&:empty]:before:content-[attr(data-placeholder)] [&:empty]:before:text-muted-foreground [&:empty]:before:pointer-events-none',
          // Inline code styling inside editor
          '[&_.inline-code]:bg-muted [&_.inline-code]:text-primary [&_.inline-code]:px-1.5 [&_.inline-code]:py-0.5 [&_.inline-code]:rounded [&_.inline-code]:font-mono [&_.inline-code]:text-xs [&_.inline-code]:border [&_.inline-code]:border-border',
          // Code block styling inside editor
          '[&_.code-block]:bg-[#1e1e2e] [&_.code-block]:text-[#cdd6f4] [&_.code-block]:rounded-lg [&_.code-block]:p-4 [&_.code-block]:my-2 [&_.code-block]:font-mono [&_.code-block]:text-xs [&_.code-block]:overflow-x-auto [&_.code-block]:whitespace-pre-wrap [&_.code-block]:border [&_.code-block]:border-border',
          '[&_img]:cursor-pointer'
        )}
      />

      {mode === 'html' && (
        <div className="space-y-1.5 p-3">
          <textarea
            value={code}
            onChange={(e) => setCode(e.target.value)}
            rows={14}
            spellCheck={false}
            aria-label="Description HTML"
            placeholder="<h2>Heading</h2>&#10;<p>Description…</p>"
            className="min-h-[18rem] w-full resize-y rounded-md border border-input bg-background px-3 py-2 font-mono text-[13px] leading-relaxed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <p className="text-[11px] text-muted-foreground">
            Paste or write HTML here.  "Edit"Switching back keeps only safe tags (scripts and the like are removed).
          </p>
        </div>
      )}
    </div>
  );
};

export default RichTextEditor;
