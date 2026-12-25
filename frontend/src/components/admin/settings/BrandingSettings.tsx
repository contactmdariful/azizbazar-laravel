import { useState, useEffect, useRef } from 'react';
import { isImageSizeOk, MAX_IMAGE_SIZE_KB } from "@/lib/file-size";
import { useMutation, useQueryClient, useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Save, Upload, Trash2, Image as ImageIcon } from 'lucide-react';
import { Json } from '@/integrations/supabase/types';

interface BrandingConfig {
  logo_url?: string;
  header_logo_url?: string;
  footer_logo_url?: string;
  header_logo_height?: number;
  footer_logo_height?: number;
  square_logo_url?: string;
  favicon_url?: string;
}

const BrandingSettings = () => {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const headerLogoInputRef = useRef<HTMLInputElement>(null);
  const footerLogoInputRef = useRef<HTMLInputElement>(null);
  const squareLogoInputRef = useRef<HTMLInputElement>(null);
  const faviconInputRef = useRef<HTMLInputElement>(null);

  const [headerLogoUrl, setHeaderLogoUrl] = useState<string>('');
  const [footerLogoUrl, setFooterLogoUrl] = useState<string>('');
  const [headerLogoHeight, setHeaderLogoHeight] = useState<number>(36);
  const [footerLogoHeight, setFooterLogoHeight] = useState<number>(32);
  const [squareLogoUrl, setSquareLogoUrl] = useState<string>('');
  const [faviconUrl, setFaviconUrl] = useState<string>('');
  const [uploadingHeaderLogo, setUploadingHeaderLogo] = useState(false);
  const [uploadingFooterLogo, setUploadingFooterLogo] = useState(false);
  const [uploadingSquareLogo, setUploadingSquareLogo] = useState(false);
  const [uploadingFavicon, setUploadingFavicon] = useState(false);

  const { data: siteInfo, isLoading } = useQuery({
    queryKey: ['admin-site-info-branding'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('site_settings')
        .select('*')
        .eq('key', 'site_info')
        .maybeSingle();

      if (error) throw error;
      return (data?.value ?? null) as unknown as (BrandingConfig & { name_en?: string; name_bn?: string; phone?: string; email?: string; address?: string }) | null;
    },
  });

  useEffect(() => {
    if (siteInfo) {
      // Support legacy logo_url as fallback for both header and footer
      const legacyLogo = siteInfo.logo_url || '';
      setHeaderLogoUrl(siteInfo.header_logo_url || legacyLogo);
      setFooterLogoUrl(siteInfo.footer_logo_url || legacyLogo);
      setHeaderLogoHeight(siteInfo.header_logo_height || 36);
      setFooterLogoHeight(siteInfo.footer_logo_height || 32);
      setSquareLogoUrl(siteInfo.square_logo_url || '');
      setFaviconUrl(siteInfo.favicon_url || '');
    }
  }, [siteInfo]);

  const updateBrandingMutation = useMutation({
    mutationFn: async (branding: Partial<BrandingConfig>) => {
      // Always read the latest saved value so name/phone/email/address are never wiped
      const { data: existing, error: readError } = await supabase
        .from('site_settings')
        .select('id, value')
        .eq('key', 'site_info')
        .maybeSingle();
      if (readError) throw readError;

      const current = (existing?.value as Record<string, unknown>) || {};
      const updatedInfo = {
        ...current,
        ...branding,
        logo_url: branding.header_logo_url || branding.logo_url || (current.logo_url as string | undefined),
      };

      if (existing) {
        const { error } = await supabase
          .from('site_settings')
          .update({ value: updatedInfo as unknown as Json })
          .eq('key', 'site_info');
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('site_settings')
          .insert({ key: 'site_info', value: updatedInfo as unknown as Json });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-site-info-branding'] });
      queryClient.invalidateQueries({ queryKey: ['admin-site-info'] });
      queryClient.invalidateQueries({ queryKey: ['site-info'] });
      toast({ title: 'Branding updated successfully' });
    },
    onError: (error) => {
      toast({ title: 'Error updating branding', description: error.message, variant: 'destructive' });
    },
  });

  const uploadFile = async (file: File, type: 'logo' | 'favicon'): Promise<string | null> => {
    const fileExt = file.name.split('.').pop();
    const fileName = `${type}-${Date.now()}.${fileExt}`;
    const filePath = `${type}/${fileName}`;

    const { error: uploadError } = await supabase.storage
      .from('branding')
      .upload(filePath, file, { upsert: true });

    if (uploadError) throw uploadError;

    const { data: urlData } = supabase.storage
      .from('branding')
      .getPublicUrl(filePath);

    return urlData.publicUrl;
  };

  const handleLogoUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'header' | 'footer'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast({ title: 'Invalid file type', description: 'Please upload an image file', variant: 'destructive' });
      return;
    }
    if (!isImageSizeOk(file)) {
      toast({ title: 'ফাইল বেশি বড়!', description: 'আপনার ফাইলের সাইজ ১০০ KB এর বেশি। অনুগ্রহ করে ১০০ KB এর নিচে নিয়ে আসুন।', variant: 'destructive' });
      return;
    }

    const setUploading = target === 'header' ? setUploadingHeaderLogo : setUploadingFooterLogo;
    const setUrl = target === 'header' ? setHeaderLogoUrl : setFooterLogoUrl;
    const inputRef = target === 'header' ? headerLogoInputRef : footerLogoInputRef;

    setUploading(true);
    try {
      const url = await uploadFile(file, 'logo');
      if (url) {
        setUrl(url);
        toast({ title: `${target === 'header' ? 'Header' : 'Footer'} logo uploaded`, description: 'Click Save to apply changes' });
      }
    } catch (error) {
      toast({ title: 'Error uploading logo', description: error instanceof Error ? error.message : 'Unknown error', variant: 'destructive' });
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const handleSquareLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast({ title: 'Invalid file type', description: 'Please upload an image file', variant: 'destructive' });
      return;
    }
    if (!isImageSizeOk(file)) {
      toast({ title: 'ফাইল বেশি বড়!', description: 'আপনার ফাইলের সাইজ ১০০ KB এর বেশি। অনুগ্রহ করে ১০০ KB এর নিচে নিয়ে আসুন।', variant: 'destructive' });
      return;
    }
    setUploadingSquareLogo(true);
    try {
      const url = await uploadFile(file, 'logo');
      if (url) {
        setSquareLogoUrl(url);
        toast({ title: 'Square logo uploaded', description: 'Click Save to apply changes' });
      }
    } catch (error) {
      toast({ title: 'Error uploading square logo', description: error instanceof Error ? error.message : 'Unknown error', variant: 'destructive' });
    } finally {
      setUploadingSquareLogo(false);
      if (squareLogoInputRef.current) squareLogoInputRef.current.value = '';
    }
  };

  const handleFaviconUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const validTypes = ['image/png', 'image/x-icon', 'image/ico', 'image/svg+xml', 'image/jpeg'];
    if (!validTypes.some(type => file.type.includes(type.split('/')[1])) && !file.name.endsWith('.ico')) {
      toast({ title: 'Invalid file type', description: 'Please upload PNG, ICO, SVG, or JPG file', variant: 'destructive' });
      return;
    }
    if (!isImageSizeOk(file)) {
      toast({ title: 'ফাইল বেশি বড়!', description: 'আপনার ফাইলের সাইজ ১০০ KB এর বেশি। অনুগ্রহ করে ১০০ KB এর নিচে নিয়ে আসুন।', variant: 'destructive' });
      return;
    }
    setUploadingFavicon(true);
    try {
      const url = await uploadFile(file, 'favicon');
      if (url) {
        setFaviconUrl(url);
        toast({ title: 'Favicon uploaded', description: 'Click Save to apply changes' });
      }
    } catch (error) {
      toast({ title: 'Error uploading favicon', description: error instanceof Error ? error.message : 'Unknown error', variant: 'destructive' });
    } finally {
      setUploadingFavicon(false);
      if (faviconInputRef.current) faviconInputRef.current.value = '';
    }
  };

  const handleSave = () => {
    updateBrandingMutation.mutate({
      header_logo_url: headerLogoUrl || undefined,
      footer_logo_url: footerLogoUrl || undefined,
      header_logo_height: headerLogoHeight,
      footer_logo_height: footerLogoHeight,
      square_logo_url: squareLogoUrl || undefined,
      favicon_url: faviconUrl || undefined,
    });
  };

  if (isLoading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center py-8">
          <Loader2 className="h-6 w-6 animate-spin" />
        </CardContent>
      </Card>
    );
  }

  const LogoUploadBlock = ({
    label,
    description,
    logoUrl,
    onRemove,
    inputRef,
    uploading,
    onUpload,
    heightValue,
    onHeightChange,
    heightLabel,
  }: {
    label: string;
    description: string;
    logoUrl: string;
    onRemove: () => void;
    inputRef: React.RefObject<HTMLInputElement>;
    uploading: boolean;
    onUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
    heightValue: number;
    onHeightChange: (v: number) => void;
    heightLabel: string;
  }) => (
    <div className="space-y-4 p-4 rounded-lg border border-border bg-muted/20">
      <div>
        <Label className="text-base font-semibold">{label}</Label>
        <p className="text-sm text-muted-foreground mt-0.5">{description}</p>
      </div>
      <div className="flex items-start gap-6">
        <div className="flex-shrink-0">
          {logoUrl ? (
            <div className="relative group">
              <img
                src={logoUrl}
                alt={label}
                style={{ height: `${heightValue}px` }}
                className="max-w-[200px] object-contain border rounded-lg p-2 bg-background"
              />
              <Button
                variant="destructive"
                size="icon"
                className="absolute -top-2 -right-2 h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity"
                onClick={onRemove}
              >
                <Trash2 className="h-3 w-3" />
              </Button>
            </div>
          ) : (
            <div className="h-20 w-32 border-2 border-dashed rounded-lg flex items-center justify-center bg-muted/50">
              <ImageIcon className="h-8 w-8 text-muted-foreground" />
            </div>
          )}
        </div>
        <div className="space-y-2 flex-1">
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            onChange={onUpload}
            className="hidden"
          />
          <Button
            variant="outline"
            onClick={() => inputRef.current?.click()}
            disabled={uploading}
          >
            {uploading ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Upload className="mr-2 h-4 w-4" />
            )}
            Upload {label}
          </Button>
          <p className="text-xs text-muted-foreground">
            PNG or SVG, max {MAX_IMAGE_SIZE_KB / 1024}MB, transparent background
          </p>
        </div>
      </div>

      {/* Size control */}
      <div className="space-y-2">
        <Label className="text-sm">{heightLabel}: {heightValue}px</Label>
        <Slider
          value={[heightValue]}
          onValueChange={(v) => onHeightChange(v[0])}
          min={20}
          max={80}
          step={2}
          className="w-full max-w-xs"
        />
        <p className="text-xs text-muted-foreground">Adjust height from 20px to 80px</p>
      </div>
    </div>
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ImageIcon className="h-5 w-5" />
          Logo & Favicon
        </CardTitle>
        <CardDescription>
          Upload separate logos for header and footer with custom sizing. These will appear across your store.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Header Logo */}
        <LogoUploadBlock
          label="Header Logo"
          description="Displayed in the site header/navigation bar"
          logoUrl={headerLogoUrl}
          onRemove={() => setHeaderLogoUrl('')}
          inputRef={headerLogoInputRef as React.RefObject<HTMLInputElement>}
          uploading={uploadingHeaderLogo}
          onUpload={(e) => handleLogoUpload(e, 'header')}
          heightValue={headerLogoHeight}
          onHeightChange={setHeaderLogoHeight}
          heightLabel="Header Logo Height"
        />

        {/* Footer Logo */}
        <LogoUploadBlock
          label="Footer Logo"
          description="Displayed in the site footer. If empty, header logo will be used."
          logoUrl={footerLogoUrl}
          onRemove={() => setFooterLogoUrl('')}
          inputRef={footerLogoInputRef as React.RefObject<HTMLInputElement>}
          uploading={uploadingFooterLogo}
          onUpload={(e) => handleLogoUpload(e, 'footer')}
          heightValue={footerLogoHeight}
          onHeightChange={setFooterLogoHeight}
          heightLabel="Footer Logo Height"
        />

        {/* Square Logo Upload */}
        <div className="space-y-4 p-4 rounded-lg border border-border bg-muted/20">
          <div>
            <Label className="text-base font-semibold">Square Logo (Login Page)</Label>
            <p className="text-sm text-muted-foreground mt-0.5">
              Shown on the admin login page. Use a square image for best results.
            </p>
          </div>
          <div className="flex items-start gap-6">
            <div className="flex-shrink-0">
              {squareLogoUrl ? (
                <div className="relative group">
                  <img
                    src={squareLogoUrl}
                    alt="Square logo"
                    className="h-20 w-20 object-contain border rounded-lg p-2 bg-background"
                  />
                  <Button
                    variant="destructive"
                    size="icon"
                    className="absolute -top-2 -right-2 h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity"
                    onClick={() => setSquareLogoUrl('')}
                  >
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </div>
              ) : (
                <div className="h-20 w-20 border-2 border-dashed rounded-lg flex items-center justify-center bg-muted/50">
                  <ImageIcon className="h-8 w-8 text-muted-foreground" />
                </div>
              )}
            </div>
            <div className="space-y-2">
              <input
                ref={squareLogoInputRef}
                type="file"
                accept="image/*"
                onChange={handleSquareLogoUpload}
                className="hidden"
              />
              <Button
                variant="outline"
                onClick={() => squareLogoInputRef.current?.click()}
                disabled={uploadingSquareLogo}
              >
                {uploadingSquareLogo ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Upload className="mr-2 h-4 w-4" />
                )}
                Upload Square Logo
              </Button>
              <p className="text-xs text-muted-foreground">
                Recommended: 200x200 PNG or SVG, max {MAX_IMAGE_SIZE_KB / 1024}MB
              </p>
            </div>
          </div>
        </div>

        {/* Favicon Upload */}
        <div className="space-y-4 p-4 rounded-lg border border-border bg-muted/20">
          <Label className="text-base font-semibold">Favicon</Label>
          <div className="flex items-start gap-6">
            <div className="flex-shrink-0">
              {faviconUrl ? (
                <div className="relative group">
                  <img
                    src={faviconUrl}
                    alt="Favicon"
                    className="h-12 w-12 object-contain border rounded-lg p-1 bg-background"
                  />
                  <Button
                    variant="destructive"
                    size="icon"
                    className="absolute -top-2 -right-2 h-5 w-5 opacity-0 group-hover:opacity-100 transition-opacity"
                    onClick={() => setFaviconUrl('')}
                  >
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </div>
              ) : (
                <div className="h-12 w-12 border-2 border-dashed rounded-lg flex items-center justify-center bg-muted/50">
                  <ImageIcon className="h-5 w-5 text-muted-foreground" />
                </div>
              )}
            </div>
            <div className="space-y-2">
              <input
                ref={faviconInputRef}
                type="file"
                accept=".ico,.png,.svg,.jpg,.jpeg"
                onChange={handleFaviconUpload}
                className="hidden"
              />
              <Button
                variant="outline"
                onClick={() => faviconInputRef.current?.click()}
                disabled={uploadingFavicon}
              >
                {uploadingFavicon ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Upload className="mr-2 h-4 w-4" />
                )}
                Upload Favicon
              </Button>
              <p className="text-xs text-muted-foreground">
                Recommended: 32x32 or 64x64 PNG/ICO, max {MAX_IMAGE_SIZE_KB / 1024}MB
              </p>
            </div>
          </div>
        </div>

        {/* Preview Section */}
        <div className="rounded-lg border p-4 space-y-4">
          <Label className="text-base font-semibold">Preview</Label>
          <div className="space-y-3">
            <div>
              <p className="text-xs text-muted-foreground mb-1.5">Header Preview</p>
              <div className="flex items-center gap-4 p-3 bg-background rounded-md border">
                {faviconUrl && <img src={faviconUrl} alt="Favicon" className="h-4 w-4" />}
                {headerLogoUrl ? (
                  <img src={headerLogoUrl} alt="Header logo" style={{ height: `${headerLogoHeight}px` }} className="max-w-[150px] object-contain" />
                ) : (
                  <span className="font-semibold text-primary">Your Store Name</span>
                )}
              </div>
            </div>
            <div>
              <p className="text-xs text-muted-foreground mb-1.5">Footer Preview</p>
              <div className="flex items-center gap-4 p-3 bg-[#0c1645] rounded-md">
                {(footerLogoUrl || headerLogoUrl) ? (
                  <img
                    src={footerLogoUrl || headerLogoUrl}
                    alt="Footer logo"
                    style={{ height: `${footerLogoHeight}px` }}
                    className="max-w-[150px] object-contain brightness-0 invert"
                  />
                ) : (
                  <span className="font-semibold text-white">Your Store Name</span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Save Button */}
        <Button onClick={handleSave} disabled={updateBrandingMutation.isPending}>
          {updateBrandingMutation.isPending ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Save className="mr-2 h-4 w-4" />
          )}
          Save Branding
        </Button>
      </CardContent>
    </Card>
  );
};

export default BrandingSettings;
