import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Loader2, Search, Plus, Minus, Package } from 'lucide-react';

interface ProductVariant {
  id: string;
  size_id: string | null;
  color_id: string | null;
  stock: number;
  sizes: { id: string; name: string } | null;
  colors: { id: string; name: string; hex_code: string } | null;
}

interface ProductWithVariants {
  id: string;
  name_en: string;
  price: number;
  cost_price: number | null;
  product_variants: ProductVariant[];
  product_images: { image_url: string }[];
}

interface AddOrderItemModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orderId: string;
  /** When the order belongs to a reseller, pass its reseller fields so this modal can
   *  pull the reseller's cost and recalculate reseller_profit when an item is added. */
  resellerId?: string | null;
  resellerBaseAmount?: number;
  resellerSaleAmount?: number;
  resellerPackagingCost?: number;
  onItemAdded: () => void;
}

const AddOrderItemModal = ({
  open,
  onOpenChange,
  orderId,
  resellerId = null,
  resellerBaseAmount = 0,
  resellerSaleAmount = 0,
  resellerPackagingCost = 0,
  onItemAdded,
}: AddOrderItemModalProps) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProduct, setSelectedProduct] = useState<ProductWithVariants | null>(null);
  const [selectedSizeId, setSelectedSizeId] = useState<string | null>(null);
  const [selectedColorId, setSelectedColorId] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [isAdding, setIsAdding] = useState(false);
  const [mode, setMode] = useState<'catalog' | 'custom'>('catalog');
  const [customName, setCustomName] = useState('');
  const [customPrice, setCustomPrice] = useState('');
  const [customCost, setCustomCost] = useState('');
  const [customQty, setCustomQty] = useState(1);
  // Only used when this order belongs to a reseller: the price the reseller told us
  // they're selling this newly-added item for, so reseller_profit stays correct.
  const [resellerItemSellingPrice, setResellerItemSellingPrice] = useState('');

  const isResellerOrder = Boolean(resellerId);

  const { data: resellerUnitCost } = useQuery({
    queryKey: ['reseller-price-for-item', resellerId, selectedProduct?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('product_reseller_prices')
        .select('reseller_price')
        .eq('product_id', selectedProduct!.id)
        .maybeSingle();
      if (error) throw error;
      return data ? Number(data.reseller_price) : null;
    },
    enabled: isResellerOrder && Boolean(selectedProduct?.id),
  });

  const { data: products, isLoading } = useQuery({
    queryKey: ['admin-products-search-variants', searchQuery],
    queryFn: async () => {
      let query = supabase
        .from('products')
        .select(`
          id,
          name_en,
          price,
          cost_price,
          product_variants (
            id,
            size_id,
            color_id,
            stock,
            sizes (id, name),
            colors (id, name, hex_code)
          ),
          product_images (image_url)
        `)
        .eq('is_active', true)
        .order('name_en');

      if (searchQuery.trim()) {
        query = query.ilike('name_en', `%${searchQuery}%`);
      }

      query = query.limit(20);

      const { data, error } = await query;
      if (error) throw error;
      return data as ProductWithVariants[];
    },
    enabled: open,
  });

  // Get unique sizes and colors from variants
  const availableSizes = selectedProduct?.product_variants
    .filter(v => v.sizes && v.stock > 0)
    .reduce((acc, v) => {
      if (v.sizes && !acc.find(s => s.id === v.sizes!.id)) {
        acc.push(v.sizes);
      }
      return acc;
    }, [] as { id: string; name: string }[]) || [];

  const availableColors = selectedProduct?.product_variants
    .filter(v => {
      // Filter colors based on selected size
      if (selectedSizeId) {
        return v.size_id === selectedSizeId && v.colors && v.stock > 0;
      }
      return v.colors && v.stock > 0;
    })
    .reduce((acc, v) => {
      if (v.colors && !acc.find(c => c.id === v.colors!.id)) {
        acc.push(v.colors);
      }
      return acc;
    }, [] as { id: string; name: string; hex_code: string }[]) || [];

  // Find the selected variant and its stock
  const selectedVariant = selectedProduct?.product_variants.find(v => {
    const sizeMatch = selectedSizeId ? v.size_id === selectedSizeId : v.size_id === null;
    const colorMatch = selectedColorId ? v.color_id === selectedColorId : v.color_id === null;
    return sizeMatch && colorMatch;
  });
  const selectedVariantStock = selectedVariant?.stock || 0;

  // Check if selection is complete
  const hasColors = availableColors.length > 0;
  const hasSizes = availableSizes.length > 0;
  const resellerPriceNum = Number(resellerItemSellingPrice);
  const resellerCostForSelection = (resellerUnitCost ?? 0) * quantity;
  const isResellerPriceValid =
    !isResellerOrder ||
    (Number.isFinite(resellerPriceNum) && resellerPriceNum > 0 && resellerPriceNum >= resellerCostForSelection);
  const isSelectionComplete =
    (!hasSizes || selectedSizeId) &&
    (!hasColors || selectedColorId) &&
    selectedVariantStock > 0 &&
    isResellerPriceValid;

  const handleAddItem = async () => {
    if (!selectedProduct || !isSelectionComplete) return;

    setIsAdding(true);
    try {
      const itemTotal = selectedProduct.price * quantity;

      // Get size and color names for display
      const sizeName = selectedVariant?.sizes?.name || '';
      const colorName = selectedVariant?.colors?.name || null;

      // For a reseller order, the item's cost for profit purposes is the reseller price
      // (what we charge the reseller), not the product's generic cost_price.
      const itemCostPrice = isResellerOrder
        ? (resellerUnitCost ?? selectedProduct.cost_price ?? 0)
        : selectedProduct.cost_price || 0;

      // Insert new order item
      const { error: insertError } = await supabase
        .from('order_items')
        .insert({
          order_id: orderId,
          product_id: selectedProduct.id,
          product_name: selectedProduct.name_en,
          product_price: selectedProduct.price,
          cost_price: itemCostPrice,
          size: sizeName as any, // Size name stored in size field
          color: colorName,
          quantity,
          total: itemTotal,
        });

      if (insertError) throw insertError;

      // Get current order to recalculate totals
      const { data: currentOrder, error: orderError } = await supabase
        .from('orders')
        .select('subtotal, shipping_cost, discount_amount')
        .eq('id', orderId)
        .single();

      if (orderError) throw orderError;

      const newSubtotal = Number(currentOrder.subtotal) + itemTotal;
      const discountAmount = Number(currentOrder.discount_amount) || 0;
      const newTotal = newSubtotal + Number(currentOrder.shipping_cost) - discountAmount;

      const orderUpdate: Record<string, unknown> = {
        subtotal: newSubtotal,
        total: newTotal,
      };

      if (isResellerOrder) {
        const newBase = resellerBaseAmount + itemCostPrice * quantity;
        const newSale = resellerSaleAmount + resellerPriceNum;
        orderUpdate.reseller_base_amount = newBase;
        orderUpdate.reseller_sale_amount = newSale;
        orderUpdate.reseller_profit = newSale - newBase - resellerPackagingCost;
      }

      // Update order totals
      const { error: updateError } = await supabase
        .from('orders')
        .update(orderUpdate)
        .eq('id', orderId);

      if (updateError) throw updateError;

      onItemAdded();
      handleClose();
    } catch (error) {
      console.error('Error adding item:', error);
    } finally {
      setIsAdding(false);
    }
  };

  const customPriceNum = Number(customPrice);
  const customCostNum = customCost.trim() === '' ? 0 : Number(customCost);
  // For a reseller order there is no catalog reseller_price to look up for a custom item,
  // so the admin must enter the reseller's cost for it directly (not optional, unlike a
  // normal order where it's just for internal profit reporting).
  const isCustomValid =
    customName.trim().length > 0 &&
    customName.trim().length <= 200 &&
    Number.isFinite(customPriceNum) && customPriceNum > 0 &&
    Number.isFinite(customCostNum) && customCostNum >= 0 &&
    customQty >= 1 &&
    (!isResellerOrder || (customCost.trim() !== '' && customCostNum >= 0 && customPriceNum >= customCostNum));

  const handleAddCustom = async () => {
    if (!isCustomValid) return;
    setIsAdding(true);
    try {
      const itemTotal = customPriceNum * customQty;
      const { error: insertError } = await supabase.from('order_items').insert({
        order_id: orderId,
        product_id: null,
        product_name: customName.trim(),
        product_price: customPriceNum,
        cost_price: customCostNum,
        size: null,
        color: null,
        quantity: customQty,
        total: itemTotal,
      });
      if (insertError) throw insertError;

      const { data: currentOrder, error: orderError } = await supabase
        .from('orders')
        .select('subtotal, shipping_cost, discount_amount')
        .eq('id', orderId)
        .single();
      if (orderError) throw orderError;

      const newSubtotal = Number(currentOrder.subtotal) + itemTotal;
      const newTotal = newSubtotal + Number(currentOrder.shipping_cost) - (Number(currentOrder.discount_amount) || 0);
      const orderUpdate: Record<string, unknown> = { subtotal: newSubtotal, total: newTotal };

      if (isResellerOrder) {
        const newBase = resellerBaseAmount + customCostNum * customQty;
        const newSale = resellerSaleAmount + itemTotal;
        orderUpdate.reseller_base_amount = newBase;
        orderUpdate.reseller_sale_amount = newSale;
        orderUpdate.reseller_profit = newSale - newBase - resellerPackagingCost;
      }

      const { error: updateError } = await supabase
        .from('orders')
        .update(orderUpdate)
        .eq('id', orderId);
      if (updateError) throw updateError;

      onItemAdded();
      handleClose();
    } catch (error) {
      console.error('Error adding custom item:', error);
    } finally {
      setIsAdding(false);
    }
  };

  const handleClose = () => {
    setMode('catalog');
    setCustomName('');
    setCustomPrice('');
    setCustomCost('');
    setCustomQty(1);
    setSearchQuery('');
    setSelectedProduct(null);
    setSelectedSizeId(null);
    setSelectedColorId(null);
    setQuantity(1);
    setResellerItemSellingPrice('');
    onOpenChange(false);
  };

  // Get variant count for product list
  const getVariantCount = (product: ProductWithVariants) => {
    return product.product_variants.filter(v => v.stock > 0).length;
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-lg grid-cols-[minmax(0,1fr)] max-h-[90vh] overflow-y-auto overflow-x-hidden">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Package className="h-5 w-5" />
            Add Item to Order
          </DialogTitle>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
          <Button type="button" size="sm" variant={mode === 'catalog' ? 'default' : 'ghost'} onClick={() => setMode('catalog')}>
            From website
          </Button>
          <Button type="button" size="sm" variant={mode === 'custom' ? 'default' : 'ghost'} onClick={() => setMode('custom')}>
            Custom item
          </Button>
        </div>

        {mode === 'custom' ? (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              For a product that is not on the website. It is added to the bill only — no stock is changed.
            </p>
            <div className="space-y-2">
              <Label>Product name *</Label>
              <Input value={customName} maxLength={200} onChange={(e) => setCustomName(e.target.value)} placeholder="e.g. Extra phone cover" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>Selling price (৳) *</Label>
                <Input type="number" min={1} value={customPrice} onChange={(e) => setCustomPrice(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>Cost price (৳){isResellerOrder ? ' *' : ''}</Label>
                <Input type="number" min={0} value={customCost} onChange={(e) => setCustomCost(e.target.value)} placeholder={isResellerOrder ? 'Required for reseller orders' : 'For profit report'} />
              </div>
            </div>
            {isResellerOrder && (
              <p className="text-xs text-muted-foreground">
                This is a reseller order — the cost price above is what the reseller owes for this item, and the selling price must be at least that much so their profit stays correct.
              </p>
            )}
            <div className="space-y-2">
              <Label>Quantity</Label>
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" size="icon" onClick={() => setCustomQty(Math.max(1, customQty - 1))} disabled={customQty <= 1}>
                  <Minus className="h-4 w-4" />
                </Button>
                <Input type="number" min={1} value={customQty} onChange={(e) => setCustomQty(Math.max(1, parseInt(e.target.value) || 1))} className="w-20 text-center" />
                <Button type="button" variant="outline" size="icon" onClick={() => setCustomQty(customQty + 1)}>
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
            </div>
            {isCustomValid && (
              <div className="flex justify-between items-center p-3 bg-primary/5 rounded-lg">
                <span className="font-medium">Item Total</span>
                <span className="text-lg font-bold">৳{customPriceNum * customQty}</span>
              </div>
            )}
          </div>
        ) : (
        <div className="space-y-4">
          {/* Search */}
          <div className="space-y-2">
            <Label>Search Products</Label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search by name..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9"
              />
            </div>
          </div>

          {/* Product List */}
          {!selectedProduct && (
            <div className="max-h-60 overflow-y-auto border rounded-md">
              {isLoading ? (
                <div className="p-4 text-center">
                  <Loader2 className="h-5 w-5 animate-spin mx-auto" />
                </div>
              ) : products?.length === 0 ? (
                <div className="p-4 text-center text-muted-foreground">
                  No products found
                </div>
              ) : (
                products?.map((product) => (
                  <button
                    key={product.id}
                    className="w-full flex items-center gap-3 p-3 hover:bg-muted/50 transition-colors border-b last:border-0 text-left"
                    onClick={() => setSelectedProduct(product)}
                  >
                    {product.product_images?.[0]?.image_url ? (
                      <img
                        src={product.product_images[0].image_url}
                        alt={product.name_en}
                        className="h-12 w-12 object-cover rounded"
                      />
                    ) : (
                      <div className="h-12 w-12 bg-muted rounded flex items-center justify-center">
                        <Package className="h-5 w-5 text-muted-foreground" />
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="font-medium truncate">{product.name_en}</div>
                      <div className="text-sm text-muted-foreground">৳{product.price}</div>
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {getVariantCount(product)} variants available
                    </div>
                  </button>
                ))
              )}
            </div>
          )}

          {/* Selected Product */}
          {selectedProduct && (
            <div className="space-y-4">
              <div className="flex items-center gap-3 p-3 bg-muted/50 rounded-lg">
                {selectedProduct.product_images?.[0]?.image_url ? (
                  <img
                    src={selectedProduct.product_images[0].image_url}
                    alt={selectedProduct.name_en}
                    className="h-16 w-16 object-cover rounded"
                  />
                ) : (
                  <div className="h-16 w-16 bg-muted rounded flex items-center justify-center">
                    <Package className="h-6 w-6 text-muted-foreground" />
                  </div>
                )}
                <div className="flex-1">
                  <div className="font-medium">{selectedProduct.name_en}</div>
                  <div className="text-lg font-semibold">৳{selectedProduct.price}</div>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSelectedProduct(null);
                    setSelectedSizeId(null);
                    setSelectedColorId(null);
                  }}
                >
                  Change
                </Button>
              </div>

              {/* Size Selection */}
              {hasSizes && (
                <div className="space-y-2">
                  <Label>Select Size</Label>
                  <div className="flex flex-wrap gap-2">
                    {availableSizes.map((size) => {
                      // Calculate total stock for this size
                      const sizeStock = selectedProduct.product_variants
                        .filter(v => v.size_id === size.id && v.stock > 0)
                        .reduce((sum, v) => sum + v.stock, 0);
                      
                      return (
                        <Button
                          key={size.id}
                          type="button"
                          variant={selectedSizeId === size.id ? 'default' : 'outline'}
                          size="sm"
                          onClick={() => {
                            setSelectedSizeId(size.id);
                            setSelectedColorId(null); // Reset color when size changes
                            setQuantity(1);
                          }}
                        >
                          {size.name}
                          <Badge variant="secondary" className="ml-1 text-xs">
                            {sizeStock}
                          </Badge>
                        </Button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Color Selection */}
              {hasColors && (!hasSizes || selectedSizeId) && (
                <div className="space-y-2">
                  <Label>Select Color</Label>
                  <div className="flex flex-wrap gap-2">
                    {availableColors.map((color) => {
                      // Get stock for this specific size-color combination
                      const colorStock = selectedProduct.product_variants
                        .filter(v => 
                          (!selectedSizeId || v.size_id === selectedSizeId) && 
                          v.color_id === color.id && 
                          v.stock > 0
                        )
                        .reduce((sum, v) => sum + v.stock, 0);
                      
                      return (
                        <Button
                          key={color.id}
                          type="button"
                          variant={selectedColorId === color.id ? 'default' : 'outline'}
                          size="sm"
                          onClick={() => {
                            setSelectedColorId(color.id);
                            setQuantity(1);
                          }}
                          className="flex items-center gap-2"
                        >
                          <span 
                            className="w-4 h-4 rounded-full border border-border" 
                            style={{ backgroundColor: color.hex_code }} 
                          />
                          {color.name}
                          <Badge variant="secondary" className="ml-1 text-xs">
                            {colorStock}
                          </Badge>
                        </Button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Quantity */}
              {isSelectionComplete && (
                <div className="space-y-2">
                  <Label>Quantity (Max: {selectedVariantStock})</Label>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={() => setQuantity(Math.max(1, quantity - 1))}
                      disabled={quantity <= 1}
                    >
                      <Minus className="h-4 w-4" />
                    </Button>
                    <Input
                      type="number"
                      min={1}
                      max={selectedVariantStock}
                      value={quantity}
                      onChange={(e) => setQuantity(Math.min(selectedVariantStock, Math.max(1, parseInt(e.target.value) || 1)))}
                      className="w-20 text-center"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={() => setQuantity(Math.min(selectedVariantStock, quantity + 1))}
                      disabled={quantity >= selectedVariantStock}
                    >
                      <Plus className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              )}

              {/* Reseller selling price — required for a reseller order so profit recalculates correctly */}
              {isResellerOrder && (!hasSizes || selectedSizeId) && (!hasColors || selectedColorId) && selectedVariantStock > 0 && (
                <div className="space-y-2">
                  <Label>This reseller's selling price for this item (৳) *</Label>
                  <Input
                    type="number"
                    min={resellerCostForSelection || 1}
                    value={resellerItemSellingPrice}
                    onChange={(e) => setResellerItemSellingPrice(e.target.value)}
                    placeholder="Ask the reseller what they're selling this for"
                  />
                  <p className="text-xs text-muted-foreground">
                    Reseller's cost for this item: ৳{resellerCostForSelection.toFixed(0)} (reseller price × {quantity}). Selling price must be at least this much.
                  </p>
                </div>
              )}

              {/* Total */}
              {isSelectionComplete && (
                <div className="flex justify-between items-center p-3 bg-primary/5 rounded-lg">
                  <span className="font-medium">Item Total</span>
                  <span className="text-lg font-bold">৳{selectedProduct.price * quantity}</span>
                </div>
              )}
            </div>
          )}
        </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={handleClose}>
            Cancel
          </Button>
          <Button
            onClick={mode === 'custom' ? handleAddCustom : handleAddItem}
            disabled={isAdding || (mode === 'custom' ? !isCustomValid : (!selectedProduct || !isSelectionComplete))}
          >
            {isAdding && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Add Item
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default AddOrderItemModal;
