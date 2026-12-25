import BogoSettings from '@/components/admin/BogoSettings';
import { useState, useRef, useEffect } from 'react';
import { isImageSizeOk, MAX_IMAGE_SIZE_KB } from "@/lib/file-size";
import { MAX_PRODUCT_VIDEO_MB } from '@/lib/productVideo';
import { makeMainImage, sortProductImages } from '@/lib/productImages';
import { useMutation, useQueryClient, useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { logActivity } from '@/lib/activityLogger';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import RichTextEditor from './RichTextEditor';
import { sanitizeDescriptionHtml } from '@/lib/richDescriptionSanitize';
import { Checkbox } from '@/components/ui/checkbox';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Plus, X, Upload, Image as ImageIcon, Trash2, FolderOpen, Video, Star } from 'lucide-react';
import { ProductWithDetails, Category } from '@/types/database';
import MediaLibraryModal from './MediaLibraryModal';
import VariantMatrix, { VariantStock } from './VariantMatrix';
import { useProductVariants, useSaveProductVariants } from '@/hooks/useProductVariants';
import { useProductSpecifications, useSaveProductSpecifications, ProductSpec } from '@/hooks/useProductSpecifications';
import { useActiveBrands, useCreateBrand } from '@/hooks/useBrands';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';

interface ProductFormProps {
  product?: ProductWithDetails | null;
  onSuccess: () => void;
}

const ProductForm = ({ product, onSuccess }: ProductFormProps) => {
  const [formData, setFormData] = useState({
    name_en: product?.name_en || '',
    slug: product?.slug || '',
    description_en: product?.description_en || '',
    price: product?.price?.toString() || '',
    compare_price: product?.compare_price?.toString() || '',
    cost_price: product?.cost_price?.toString() || '',
    sku: product?.sku || '',
    video_url: product?.video_url || '',
    is_active: product?.is_active ?? true,
    is_featured: product?.is_featured ?? false,
    free_delivery: product?.free_delivery ?? false,
    bogo_enabled: (product as any)?.bogo_enabled ?? false,
    bogo_free_product_id: (product as any)?.bogo_free_product_id || '',
    bogo_ends_at: (product as any)?.bogo_ends_at ? String((product as any).bogo_ends_at).slice(0,10) : '',
    brand_id: product?.brand_id || '',
  });

  // Calculate profit margin
  const sellingPrice = parseFloat(formData.price) || 0;
  const costPrice = parseFloat(formData.cost_price) || 0;
  const profitAmount = sellingPrice - costPrice;
  const profitMargin = sellingPrice > 0 ? (profitAmount / sellingPrice) * 100 : 0;

  const [resellerPrice, setResellerPrice] = useState('');
  const [suggestedSellingPrice, setSuggestedSellingPrice] = useState('');
  useEffect(() => {
    if (!product?.id) return;
    (supabase as any).from('product_reseller_prices').select('reseller_price, suggested_selling_price')
      .eq('product_id', product.id).maybeSingle()
      .then(({ data }: any) => {
        if (data) {
          setResellerPrice(String(data.reseller_price));
          setSuggestedSellingPrice(data.suggested_selling_price != null ? String(data.suggested_selling_price) : '');
        }
      });
  }, [product?.id]);

  // Simple stock for products without variants
  const [simpleStock, setSimpleStock] = useState<string>(
    product?.variants?.find(v => !v.size_id && !v.color_id)?.stock?.toString() || '0'
  );

  // Variant state
  const [variants, setVariants] = useState<VariantStock[]>([]);
  const { data: existingVariants } = useProductVariants(product?.id || '');
  const saveVariantsMutation = useSaveProductVariants();

  // Specifications state
  const [specs, setSpecs] = useState<Array<{ spec_key: string; spec_value: string }>>([]);
  const { data: existingSpecs } = useProductSpecifications(product?.id || '');
  const saveSpecsMutation = useSaveProductSpecifications();

  // Initialize variants from existing product
  useEffect(() => {
    if (existingVariants && existingVariants.length > 0) {
      setVariants(existingVariants.map(v => ({
        sizeId: v.size_id,
        sizeName: v.size?.name || null,
        colorId: v.color_id,
        colorName: v.color?.name || null,
        colorHex: v.color?.hex_code || null,
        stock: v.stock,
      })));
    }
  }, [existingVariants]);

  // Initialize specs from existing product
  useEffect(() => {
    if (existingSpecs && existingSpecs.length > 0) {
      setSpecs(existingSpecs.map(s => ({ spec_key: s.spec_key, spec_value: s.spec_value })));
    }
  }, [existingSpecs]);

  const [selectedCategories, setSelectedCategories] = useState<string[]>(
    product?.categories?.map((c) => c.id) || []
  );

  const [imageUrl, setImageUrl] = useState('');
  const [images, setImages] = useState<{ url: string; alt: string }[]>(
    sortProductImages(product?.images || []).map((i) => ({ url: i.image_url, alt: i.alt_text || '' }))
  );
  const [isUploading, setIsUploading] = useState(false);
  const [mediaLibraryOpen, setMediaLibraryOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: activeBrands } = useActiveBrands();
  const createBrand = useCreateBrand();
  const [showQuickBrand, setShowQuickBrand] = useState(false);
  const [quickBrandName, setQuickBrandName] = useState('');
  const [showQuickCategory, setShowQuickCategory] = useState(false);
  const [quickCatName, setQuickCatName] = useState('');
  const [quickCatType, setQuickCatType] = useState('product_type');

  const { data: categories } = useQuery({
    queryKey: ['categories-all'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('categories')
        .select('*')
        .eq('is_active', true)
        .order('type')
        .order('sort_order');
      if (error) throw error;
      return data as Category[];
    },
  });

  const categoriesByType = categories?.reduce((acc, cat) => {
    if (!acc[cat.type]) acc[cat.type] = [];
    acc[cat.type].push(cat);
    return acc;
  }, {} as Record<string, Category[]>);

  const generateSlug = (name: string, addSuffix = false) => {
    const baseSlug = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    
    if (addSuffix) {
      const suffix = Date.now().toString(36).slice(-4);
      return `${baseSlug}-${suffix}`;
    }
    return baseSlug;
  };

  const checkSlugExists = async (slug: string, excludeId?: string): Promise<boolean> => {
    let query = supabase.from('products').select('id').eq('slug', slug);
    if (excludeId) {
      query = query.neq('id', excludeId);
    }
    const { data } = await query.maybeSingle();
    return !!data;
  };

  const mutation = useMutation({
    mutationFn: async () => {
      // Validate compare_price
      if (formData.compare_price && formData.price && parseFloat(formData.compare_price) <= parseFloat(formData.price)) {
        throw new Error('Compare Price অবশ্যই Selling Price-এর চেয়ে বেশি হতে হবে');
      }

      let slug = formData.slug || generateSlug(formData.name_en);
      
      // Check if slug exists and make it unique if needed
      const slugExists = await checkSlugExists(slug, product?.id);
      if (slugExists) {
        slug = generateSlug(formData.name_en, true);
      }
      
      const productData = {
        name_en: formData.name_en,
        slug,
        description_en: formData.description_en ? sanitizeDescriptionHtml(formData.description_en) : null,
        price: parseFloat(formData.price),
        compare_price: formData.compare_price ? parseFloat(formData.compare_price) : null,
        cost_price: formData.cost_price ? parseFloat(formData.cost_price) : 0,
        sku: formData.sku || null,
        video_url: formData.video_url || null,
        is_active: formData.is_active,
        is_featured: formData.is_featured,
        free_delivery: formData.free_delivery,
        bogo_enabled: formData.bogo_enabled && !!formData.bogo_free_product_id,
        bogo_free_product_id: formData.bogo_free_product_id || null,
        bogo_ends_at: formData.bogo_ends_at ? new Date(formData.bogo_ends_at + 'T23:59:59').toISOString() : null,
        brand_id: formData.brand_id || null,
      };

      let productId = product?.id;

      if (product) {
        const { error } = await supabase
          .from('products')
          .update(productData)
          .eq('id', product.id);
        if (error) throw error;
      } else {
        const { data, error } = await supabase
          .from('products')
          .insert(productData)
          .select()
          .single();
        if (error) throw error;
        productId = data.id;
      }

      // Save variants or simple stock
      const hasVariants = variants.length > 0;
      if (hasVariants) {
        // Save variants using the mutation
        await saveVariantsMutation.mutateAsync({
          productId: productId!,
          variants: variants.map(v => ({
            size_id: v.sizeId,
            color_id: v.colorId,
            stock: v.stock,
          })),
        });
      } else {
        // Simple stock lives on a single size/colour-less variant, updated in place
        const stockVal = parseInt(simpleStock) || 0;
        await saveVariantsMutation.mutateAsync({
          productId: productId!,
          variants: [{ size_id: null, color_id: null, stock: stockVal }],
        });
      }

      // Save reseller price (+ optional suggested selling price shown to resellers as a reference only)
      if (resellerPrice.trim()) {
        const { error: rpErr } = await (supabase as any).from('product_reseller_prices')
          .upsert({
            product_id: productId,
            reseller_price: parseFloat(resellerPrice),
            suggested_selling_price: suggestedSellingPrice.trim() ? parseFloat(suggestedSellingPrice) : null,
          });
        if (rpErr) throw rpErr;
      } else if (product) {
        await (supabase as any).from('product_reseller_prices').delete().eq('product_id', productId);
      }

      // Save specifications
      await saveSpecsMutation.mutateAsync({
        productId: productId!,
        specs: specs
          .filter(s => s.spec_key.trim() && s.spec_value.trim())
          .map((s, idx) => ({
            spec_key: s.spec_key.trim(),
            spec_value: s.spec_value.trim(),
            sort_order: idx,
          })),
      });

      // Update categories
      await supabase.from('product_categories').delete().eq('product_id', productId);
      if (selectedCategories.length > 0) {
        const { error: catError } = await supabase.from('product_categories').insert(
          selectedCategories.map((catId) => ({
            product_id: productId,
            category_id: catId,
          }))
        );
        if (catError) throw catError;
      }

      // Update images
      const { error: deleteImagesError } = await supabase.from('product_images').delete().eq('product_id', productId);
      if (deleteImagesError) throw deleteImagesError;
      if (images.length > 0) {
        const { error: imgError } = await supabase.from('product_images').insert(
          images.map((img, idx) => ({
            product_id: productId,
            image_url: img.url,
            alt_text: img.alt || null,
            sort_order: idx,
          }))
        );
        if (imgError) throw imgError;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-products'] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['product'] });
      queryClient.invalidateQueries({ queryKey: ['product-delivery'] });
      toast({ title: product ? 'Product updated' : 'Product created' });
      logActivity({ action: product ? 'update' : 'create', entityType: 'product', entityId: product?.id, details: { name: product?.name_en } });
      onSuccess();
    },
    onError: (error) => {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    },
  });

  const handleAddImage = () => {
    if (imageUrl) {
      setImages([...images, { url: imageUrl, alt: '' }]);
      setImageUrl('');
    }
  };

  const handleRemoveImage = (index: number) => {
    setImages(images.filter((_, i) => i !== index));
  };

  const [isUploadingVideo, setIsUploadingVideo] = useState(false);
  const videoInputRef = useRef<HTMLInputElement>(null);

  const handleVideoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (videoInputRef.current) videoInputRef.current.value = '';
    if (!file) return;
    if (!file.type.startsWith('video/')) {
      toast({ title: 'Invalid file type', description: `${file.name} is not a video`, variant: 'destructive' });
      return;
    }
    if (file.size > MAX_PRODUCT_VIDEO_MB * 1024 * 1024) {
      toast({ title: 'Video too large', description: `Please keep the video under ${MAX_PRODUCT_VIDEO_MB} MB.`, variant: 'destructive' });
      return;
    }
    setIsUploadingVideo(true);
    try {
      const ext = (file.name.split('.').pop() || 'mp4').toLowerCase();
      const filePath = `videos/${Date.now()}-${Math.random().toString(36).substring(2)}.${ext}`;
      const { error: uploadError } = await supabase.storage
        .from('product-images')
        .upload(filePath, file, { contentType: file.type });
      if (uploadError) {
        toast({ title: 'Video upload failed', description: uploadError.message, variant: 'destructive' });
        return;
      }
      const { data } = supabase.storage.from('product-images').getPublicUrl(filePath);
      setFormData((prev) => ({ ...prev, video_url: data.publicUrl }));
      toast({ title: 'Video uploaded', description: 'The video keeps its original shape on the product page.' });
    } catch (error) {
      console.error('Error uploading video:', error);
      toast({ title: 'Upload error', description: 'Failed to upload video', variant: 'destructive' });
    } finally {
      setIsUploadingVideo(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setIsUploading(true);
    const newImages: { url: string; alt: string }[] = [];

    try {
      for (const file of Array.from(files)) {
        // Validate file type
        if (!file.type.startsWith('image/')) {
          toast({ title: 'Invalid file type', description: `${file.name} is not an image`, variant: 'destructive' });
          continue;
        }

        if (!isImageSizeOk(file)) continue;

        const fileExt = file.name.split('.').pop();
        const fileName = `${Date.now()}-${Math.random().toString(36).substring(2)}.${fileExt}`;
        const filePath = `${fileName}`;

        const { error: uploadError } = await supabase.storage
          .from('product-images')
          .upload(filePath, file);

        if (uploadError) {
          console.error('Upload error:', uploadError);
          toast({ title: 'Upload failed', description: uploadError.message, variant: 'destructive' });
          continue;
        }

        const { data: urlData } = supabase.storage
          .from('product-images')
          .getPublicUrl(filePath);

        newImages.push({ url: urlData.publicUrl, alt: '' });
      }

      if (newImages.length > 0) {
        setImages([...images, ...newImages]);
        toast({ title: 'Images uploaded', description: `${newImages.length} image(s) uploaded successfully` });
      }
    } catch (error) {
      console.error('Error uploading images:', error);
      toast({ title: 'Upload error', description: 'Failed to upload images', variant: 'destructive' });
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const toggleCategory = (categoryId: string) => {
    setSelectedCategories((prev) =>
      prev.includes(categoryId)
        ? prev.filter((id) => id !== categoryId)
        : [...prev, categoryId]
    );
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        mutation.mutate();
      }}
      className="space-y-6"
    >
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="name_en">Name *</Label>
          <Input
            id="name_en"
            value={formData.name_en}
            onChange={(e) => setFormData({ ...formData, name_en: e.target.value })}
            required
          />
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="slug">Slug</Label>
          <Input
            id="slug"
            value={formData.slug}
            onChange={(e) => setFormData({ ...formData, slug: e.target.value })}
            placeholder="auto-generated-from-name"
          />
          {(formData.name_en || formData.slug) && (
            <p className="text-xs text-muted-foreground">
              URL: /product/<span className="font-medium text-foreground">{formData.slug || generateSlug(formData.name_en)}</span>
            </p>
          )}
        </div>
        <div className="space-y-2">
          <Label htmlFor="sku">SKU</Label>
          <Input
            id="sku"
            value={formData.sku}
            onChange={(e) => setFormData({ ...formData, sku: e.target.value })}
          />
        </div>
      </div>

      {/* Video URL */}
      <div className="space-y-2">
        <Label htmlFor="video_url">Video (Optional)</Label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            id="video_url"
            placeholder="YouTube, Facebook, Vimeo link — or upload a video file"
            value={formData.video_url}
            onChange={(e) => setFormData({ ...formData, video_url: e.target.value })}
          />
          <input
            ref={videoInputRef}
            type="file"
            accept="video/mp4,video/webm,video/quicktime"
            className="hidden"
            onChange={handleVideoUpload}
          />
          <Button
            type="button"
            variant="outline"
            className="shrink-0"
            disabled={isUploadingVideo}
            onClick={() => videoInputRef.current?.click()}
          >
            {isUploadingVideo ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Video className="mr-2 h-4 w-4" />}
            {isUploadingVideo ? 'Uploading...' : 'Upload video'}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Square (1:1) video? Upload the file here, or post it on YouTube as a normal video — the YouTube Shorts app crops videos to tall 9:16. Max {MAX_PRODUCT_VIDEO_MB} MB.
        </p>
      </div>
      <div className="space-y-2">
        <Label>Description</Label>
        <RichTextEditor
          value={formData.description_en}
          onChange={(val) => setFormData({ ...formData, description_en: val })}
          placeholder="Write product description..."
        />
      </div>

      {/* Pricing Section */}
      <div className="space-y-4">
        <Label className="text-base font-semibold">Pricing</Label>
        <div className="grid gap-4 md:grid-cols-4">
          <div className="space-y-2">
            <Label htmlFor="cost_price">Cost Price (ক্রয় মূল্য) ৳</Label>
            <Input
              id="cost_price"
              type="number"
              min="0"
              step="0.01"
              placeholder="0.00"
              value={formData.cost_price}
              onChange={(e) => setFormData({ ...formData, cost_price: e.target.value })}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="price">Selling Price (বিক্রয় মূল্য) ৳ *</Label>
            <Input
              id="price"
              type="number"
              min="0"
              step="0.01"
              value={formData.price}
              onChange={(e) => setFormData({ ...formData, price: e.target.value })}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="compare_price">Compare Price ৳</Label>
            <Input
              id="compare_price"
              type="number"
              min="0"
              step="0.01"
              value={formData.compare_price}
              onChange={(e) => setFormData({ ...formData, compare_price: e.target.value })}
              className={formData.compare_price && formData.price && parseFloat(formData.compare_price) <= parseFloat(formData.price) ? 'border-destructive' : ''}
            />
            {formData.compare_price && formData.price && parseFloat(formData.compare_price) <= parseFloat(formData.price) && (
              <p className="text-xs text-destructive">Compare Price অবশ্যই Selling Price-এর চেয়ে বেশি হতে হবে</p>
            )}
          </div>
          <div className="space-y-2">
            <Label>Profit Margin</Label>
            <div className={`p-2 rounded-lg border text-center ${profitAmount >= 0 ? 'bg-green-50 border-green-200 text-green-700' : 'bg-red-50 border-red-200 text-red-700'}`}>
              <div className="text-lg font-bold">৳{profitAmount.toFixed(0)}</div>
              <div className="text-xs">({profitMargin.toFixed(1)}%)</div>
            </div>
          </div>
        </div>
        <div className="grid gap-4 md:grid-cols-4">
          <div className="space-y-2">
            <Label htmlFor="reseller_price">Reseller Price ৳</Label>
            <Input
              id="reseller_price"
              type="number"
              min="0"
              step="0.01"
              placeholder="Only approved resellers see this"
              value={resellerPrice}
              onChange={(e) => setResellerPrice(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="suggested_selling_price">Suggested Selling Price ৳</Label>
            <Input
              id="suggested_selling_price"
              type="number"
              min="0"
              step="0.01"
              placeholder="Shown to resellers as a reference only"
              value={suggestedSellingPrice}
              onChange={(e) => setSuggestedSellingPrice(e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* Status Toggles */}
      <div className="flex flex-wrap items-center gap-6">
        <div className="flex items-center gap-2">
          <Checkbox
            id="is_active"
            checked={formData.is_active}
            onCheckedChange={(checked) =>
              setFormData({ ...formData, is_active: checked as boolean })
            }
          />
          <Label htmlFor="is_active">Active</Label>
        </div>
        <div className="flex items-center gap-2">
          <Checkbox
            id="is_featured"
            checked={formData.is_featured}
            onCheckedChange={(checked) =>
              setFormData({ ...formData, is_featured: checked as boolean })
            }
          />
          <Label htmlFor="is_featured">Featured</Label>
        </div>
        <div className="flex items-center gap-2">
          <Checkbox id="free_delivery" checked={formData.free_delivery}
            onCheckedChange={checked => setFormData({ ...formData, free_delivery: checked === true })} />
          <Label htmlFor="free_delivery">Free Delivery</Label>
        </div>
      </div>

      <BogoSettings
        enabled={formData.bogo_enabled}
        freeProductId={formData.bogo_free_product_id}
        endsAt={formData.bogo_ends_at}
        onChange={(v) => setFormData({ ...formData, ...v })}
      />

      {/* Brand */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label>Brand</Label>
          <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setShowQuickBrand(true)}>
            <Plus className="h-3 w-3 mr-1" /> Quick Add
          </Button>
        </div>
        <Select
          value={formData.brand_id}
          onValueChange={(value) => setFormData({ ...formData, brand_id: value === 'none' ? '' : value })}
        >
          <SelectTrigger className="max-w-xs">
            <SelectValue placeholder="Select brand (optional)" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">No Brand</SelectItem>
            {activeBrands?.map((brand) => (
              <SelectItem key={brand.id} value={brand.id}>
                {brand.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {/* Quick Add Brand Dialog */}
        <Dialog open={showQuickBrand} onOpenChange={setShowQuickBrand}>
          <DialogContent className="sm:max-w-sm">
            <DialogHeader>
              <DialogTitle>Quick Add Brand</DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1">
                <Label>Brand Name *</Label>
                <Input value={quickBrandName} onChange={(e) => setQuickBrandName(e.target.value)} placeholder="e.g., Nike" />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => { setShowQuickBrand(false); setQuickBrandName(''); }}>Cancel</Button>
              <Button disabled={!quickBrandName || createBrand.isPending} onClick={async () => {
                const slug = quickBrandName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
                try {
                  const result = await createBrand.mutateAsync({ name: quickBrandName, slug, logo_url: null, is_active: true, sort_order: 0 });
                  setFormData(prev => ({ ...prev, brand_id: result.id }));
                  toast({ title: 'Brand created' });
                  setShowQuickBrand(false);
                  setQuickBrandName('');
                } catch (err: any) {
                  toast({ title: 'Error', description: err.message, variant: 'destructive' });
                }
              }}>
                {createBrand.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                Create
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      {/* Categories */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <Label>Categories</Label>
          <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setShowQuickCategory(true)}>
            <Plus className="h-3 w-3 mr-1" /> Quick Add
          </Button>
        </div>
        {categoriesByType &&
          Object.entries(categoriesByType).map(([type, cats]) => (
            <div key={type} className="space-y-2">
              <Label className="text-sm text-muted-foreground capitalize">{type.replace('_', ' ')}</Label>
              <div className="flex flex-wrap gap-2">
                {cats.map((cat) => (
                  <Button
                    key={cat.id}
                    type="button"
                    variant={selectedCategories.includes(cat.id) ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => toggleCategory(cat.id)}
                  >
                    {cat.name_en}
                  </Button>
                ))}
              </div>
            </div>
          ))}

        {/* Quick Add Category Dialog */}
        <Dialog open={showQuickCategory} onOpenChange={setShowQuickCategory}>
          <DialogContent className="sm:max-w-sm">
            <DialogHeader>
              <DialogTitle>Quick Add Category</DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1">
                <Label>Category Name *</Label>
                <Input value={quickCatName} onChange={(e) => setQuickCatName(e.target.value)} placeholder="e.g., Shoes" />
              </div>
              <div className="space-y-1">
                <Label>Type</Label>
                <Select value={quickCatType} onValueChange={setQuickCatType}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="product_type">Product Type</SelectItem>
                    <SelectItem value="gender">Gender</SelectItem>
                    <SelectItem value="season">Season</SelectItem>
                    <SelectItem value="occasion">Occasion</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => { setShowQuickCategory(false); setQuickCatName(''); }}>Cancel</Button>
              <Button disabled={!quickCatName} onClick={async () => {
                const slug = quickCatName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
                try {
                  const { data, error } = await supabase.from('categories').insert({
                    name_en: quickCatName, slug, type: quickCatType, is_active: true, sort_order: 0,
                  }).select().single();
                  if (error) throw error;
                  setSelectedCategories(prev => [...prev, data.id]);
                  queryClient.invalidateQueries({ queryKey: ['categories-all'] });
                  toast({ title: 'Category created' });
                  setShowQuickCategory(false);
                  setQuickCatName('');
                } catch (err: any) {
                  toast({ title: 'Error', description: err.message, variant: 'destructive' });
                }
              }}>
                Create
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      {/* Stock & Variants */}
      <div className="space-y-2">
        <Label className="text-base font-semibold">Stock & Variants</Label>
        {variants.length === 0 ? (
          <div className="border rounded-lg p-4 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="simple_stock">Stock Quantity (স্টক সংখ্যা)</Label>
              <Input
                id="simple_stock"
                type="number"
                min="0"
                value={simpleStock}
                onChange={(e) => setSimpleStock(e.target.value)}
                placeholder="0"
                className="max-w-xs"
              />
              <p className="text-xs text-muted-foreground">
                সাধারণ প্রোডাক্টের জন্য স্টক সংখ্যা দিন। ভ্যারিয়েন্ট (সাইজ/কালার) যোগ করতে নিচে ক্লিক করুন।
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setVariants([{ sizeId: null, sizeName: null, colorId: null, colorName: null, colorHex: null, stock: 0 }])}
            >
              <Plus className="h-4 w-4 mr-1" />
              Add Color/Size Variants
            </Button>
          </div>
        ) : (
          <div className="border rounded-lg p-4">
            <VariantMatrix variants={variants} onChange={setVariants} />
          </div>
        )}
      </div>

      {/* Product Specifications */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <Label className="text-base font-semibold">Specifications</Label>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setSpecs([...specs, { spec_key: '', spec_value: '' }])}
          >
            <Plus className="h-4 w-4 mr-1" />
            Add Spec
          </Button>
        </div>
        {specs.length > 0 ? (
          <div className="space-y-2">
            {specs.map((spec, idx) => (
              <div key={idx} className="flex gap-2 items-center">
                <Input
                  placeholder="Key (e.g., RAM, Display)"
                  value={spec.spec_key}
                  onChange={(e) => {
                    const updated = [...specs];
                    updated[idx] = { ...updated[idx], spec_key: e.target.value };
                    setSpecs(updated);
                  }}
                  className="flex-1"
                />
                <Input
                  placeholder="Value (e.g., 8GB, 6.7 inch OLED)"
                  value={spec.spec_value}
                  onChange={(e) => {
                    const updated = [...specs];
                    updated[idx] = { ...updated[idx], spec_value: e.target.value };
                    setSpecs(updated);
                  }}
                  className="flex-1"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => setSpecs(specs.filter((_, i) => i !== idx))}
                  className="shrink-0"
                >
                  <Trash2 className="h-4 w-4 text-destructive" />
                </Button>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground border rounded-lg p-4 text-center">
            No specifications added. Click "Add Spec" to add product specifications like RAM, Display, Battery, etc.
          </p>
        )}
      </div>

      {/* Images */}
      <div className="space-y-4">
        <Label>Product Images</Label>
        
        {/* File Upload */}
        <div className="border-2 border-dashed rounded-lg p-4 hover:border-primary/50 transition-colors">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={handleFileUpload}
            className="hidden"
            id="image-upload"
          />
          <label
            htmlFor="image-upload"
            className="flex flex-col items-center justify-center cursor-pointer gap-2"
          >
            {isUploading ? (
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            ) : (
              <Upload className="h-8 w-8 text-muted-foreground" />
            )}
            <span className="text-sm text-muted-foreground">
              {isUploading ? 'Uploading...' : 'Click or drag images here to upload'}
            </span>
            <span className="text-xs text-muted-foreground">Max {MAX_IMAGE_SIZE_KB / 1024}MB per image • JPG, PNG, WebP</span>
          </label>
        </div>

        {/* Media Library + URL Input */}
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => setMediaLibraryOpen(true)}
          >
            <FolderOpen className="h-4 w-4 mr-1" />
            Media Library
          </Button>
          <Input
            placeholder="Or add image URL"
            value={imageUrl}
            onChange={(e) => setImageUrl(e.target.value)}
            className="flex-1"
          />
          <Button type="button" onClick={handleAddImage} size="icon" disabled={!imageUrl}>
            <Plus className="h-4 w-4" />
          </Button>
        </div>

        <MediaLibraryModal
          open={mediaLibraryOpen}
          onOpenChange={setMediaLibraryOpen}
          multiple
          defaultBucket="product-images"
          onSelect={(urls) => {
            setImages([...images, ...urls.map((url) => ({ url, alt: '' }))]);
          }}
        />

        {/* Image Preview */}
        {images.length > 0 && (
          <div className="grid grid-cols-4 md:grid-cols-6 gap-2">
            {images.map((img, idx) => (
              <div key={idx} className="relative group aspect-square">
                <img
                  src={img.url}
                  alt={img.alt || `Product image ${idx + 1}`}
                  className="h-full w-full object-cover rounded-md"
                />
                <Button
                  type="button"
                  variant="destructive"
                  size="icon"
                  className="absolute -top-2 -right-2 h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity"
                  onClick={() => handleRemoveImage(idx)}
                >
                  <X className="h-3 w-3" />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label={`Set image ${idx + 1} as main`}
                  title={idx === 0 ? 'Main image' : 'Set as main image'}
                  aria-pressed={idx === 0}
                  disabled={mutation.isPending || isUploading}
                  className="absolute top-1 left-1 h-7 w-7 rounded-md bg-background text-primary"
                  onClick={() => setImages((current) => makeMainImage(current, idx))}
                >
                  <Star className={`h-4 w-4 ${idx === 0 ? 'fill-current' : ''}`} />
                </Button>
                {idx === 0 && (
                  <span className="absolute bottom-1 left-1 text-xs bg-primary text-primary-foreground px-1 rounded">
                    Main
                  </span>
                )}
              </div>
            ))}
          </div>
        )}

        {images.length === 0 && (
          <div className="flex items-center justify-center p-8 border rounded-lg bg-muted/50">
            <div className="text-center text-muted-foreground">
              <ImageIcon className="h-8 w-8 mx-auto mb-2" />
              <p className="text-sm">No images added yet</p>
            </div>
          </div>
        )}
      </div>

      <div className="flex justify-end gap-2">
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {product ? 'Update Product' : 'Create Product'}
        </Button>
      </div>
    </form>
  );
};

export default ProductForm;
