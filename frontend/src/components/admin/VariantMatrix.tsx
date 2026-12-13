import { useState, useEffect } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { useColors } from '@/hooks/useColors';
import { Loader2, Package, Palette } from 'lucide-react';

export interface VariantStock {
  sizeId: string | null;
  sizeName: string | null;
  colorId: string | null;
  colorName: string | null;
  colorHex: string | null;
  stock: number;
}

interface VariantMatrixProps {
  variants: VariantStock[];
  onChange: (variants: VariantStock[]) => void;
}

const VariantMatrix = ({ variants, onChange }: VariantMatrixProps) => {
  const { data: colors, isLoading: colorsLoading } = useColors();
  
  const [selectedColors, setSelectedColors] = useState<string[]>([]);
  const [enableColors, setEnableColors] = useState(false);
  const [defaultStock, setDefaultStock] = useState(0);

  // Initialize selections from existing variants
  useEffect(() => {
    if (variants.length > 0) {
      const colorIds = [...new Set(variants.map(v => v.colorId).filter(Boolean) as string[])];
      setSelectedColors(colorIds);
      setEnableColors(colorIds.length > 0);
      if (colorIds.length === 0 && variants.length > 0) {
        setDefaultStock(variants[0].stock);
      }
    }
  }, []);

  // Update variants when selections change
  useEffect(() => {
    if (!colors) return;

    const newVariants: VariantStock[] = [];

    if (enableColors && selectedColors.length > 0) {
      selectedColors.forEach(colorId => {
        const color = colors.find(c => c.id === colorId);
        const existing = variants.find(v => v.colorId === colorId);
        newVariants.push({
          sizeId: null,
          sizeName: null,
          colorId,
          colorName: color?.name || null,
          colorHex: color?.hex_code || null,
          stock: existing?.stock || 0,
        });
      });
    } else {
      // Single default variant (no color)
      newVariants.push({
        sizeId: null,
        sizeName: null,
        colorId: null,
        colorName: null,
        colorHex: null,
        stock: defaultStock,
      });
    }

    onChange(newVariants);
  }, [selectedColors, enableColors, colors, defaultStock]);

  const updateStock = (colorId: string | null, stock: number) => {
    if (colorId === null) {
      setDefaultStock(stock);
      return;
    }
    const newVariants = variants.map(v => {
      if (v.colorId === colorId) {
        return { ...v, stock };
      }
      return v;
    });
    onChange(newVariants);
  };

  const toggleColor = (colorId: string) => {
    setSelectedColors(prev => 
      prev.includes(colorId) 
        ? prev.filter(id => id !== colorId)
        : [...prev, colorId]
    );
  };

  const getStock = (colorId: string | null): number => {
    if (colorId === null) return defaultStock;
    const variant = variants.find(v => v.colorId === colorId);
    return variant?.stock || 0;
  };

  const totalStock = enableColors && selectedColors.length > 0
    ? variants.reduce((sum, v) => sum + v.stock, 0)
    : defaultStock;

  if (colorsLoading) {
    return (
      <div className="flex items-center justify-center p-8">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Color Toggle */}
      <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/50">
        <Checkbox 
          id="use-colors" 
          checked={enableColors}
          onCheckedChange={(checked) => {
            setEnableColors(checked as boolean);
            if (!checked) setSelectedColors([]);
          }}
        />
        <Label htmlFor="use-colors" className="cursor-pointer flex items-center gap-2">
          <Palette className="h-4 w-4" />
          This product has color variants
        </Label>
      </div>

      {/* Color Selection */}
      {enableColors && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <Palette className="h-4 w-4 text-muted-foreground" />
            <Label className="text-base font-semibold">Select Colors</Label>
            <Badge variant="secondary">{selectedColors.length} selected</Badge>
          </div>
          <div className="flex flex-wrap gap-2">
            {colors?.map((color) => (
              <button
                key={color.id}
                type="button"
                onClick={() => toggleColor(color.id)}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-sm font-medium transition-colors border ${
                  selectedColors.includes(color.id)
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-background hover:bg-muted border-input'
                }`}
              >
                <span 
                  className="w-4 h-4 rounded-full border border-border" 
                  style={{ backgroundColor: color.hex_code }}
                />
                {color.name}
              </button>
            ))}
          </div>
          {colors?.length === 0 && (
            <p className="text-sm text-muted-foreground">No colors available. Add colors from Settings.</p>
          )}
        </div>
      )}

      {/* Stock Input */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <Label className="text-base font-semibold">Stock</Label>
          <Badge variant="outline" className="gap-1">
            <Package className="h-3 w-3" />
            Total: {totalStock}
          </Badge>
        </div>
        
        {enableColors && selectedColors.length > 0 ? (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {selectedColors.map(colorId => {
              const color = colors?.find(c => c.id === colorId);
              return (
                <div key={colorId} className="space-y-1.5">
                  <div className="flex items-center gap-1.5">
                    <span 
                      className="w-4 h-4 rounded-full border border-border" 
                      style={{ backgroundColor: color?.hex_code }}
                    />
                    <Label className="text-xs font-medium">{color?.name}</Label>
                  </div>
                  <Input
                    type="number"
                    min="0"
                    value={getStock(colorId)}
                    onChange={(e) => updateStock(colorId, parseInt(e.target.value) || 0)}
                    className="h-9 text-sm"
                  />
                </div>
              );
            })}
          </div>
        ) : (
          <div className="max-w-xs">
            <Input
              type="number"
              min="0"
              value={defaultStock}
              onChange={(e) => setDefaultStock(parseInt(e.target.value) || 0)}
              className="h-9 text-sm"
              placeholder="Enter stock quantity"
            />
          </div>
        )}
      </div>

      {!enableColors && defaultStock === 0 && (
        <div className="text-center p-6 border rounded-lg bg-muted/30">
          <Package className="h-8 w-8 mx-auto mb-2 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            Enter stock quantity above
          </p>
        </div>
      )}
    </div>
  );
};

export default VariantMatrix;
