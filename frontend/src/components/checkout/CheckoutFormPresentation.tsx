import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Check } from 'lucide-react';
import { ShippingZone } from '@/types/database';
import { deliveryCost } from '@/lib/product-delivery';

export const CheckoutIntroduction = () => (
  <div className="border-b border-border bg-primary/5 px-3 py-2 text-center sm:px-6 sm:py-2.5">
    <h1 className="checkout-bangla-heading whitespace-nowrap text-[clamp(14px,4.2vw,20px)] leading-snug font-bold text-foreground">
      অর্ডার কনফার্ম করতে নিচের তথ্যগুলো দিন।
    </h1>
  </div>
);

/** Keeps the confirm button pinned to the bottom of the visible form area. */
export const CheckoutSubmitBar = ({ children, className }: { children: ReactNode; className?: string }) => (
  <div className={cn('sticky bottom-0 z-20 -mx-4 border-t border-border bg-background/95 px-4 py-3 backdrop-blur-sm', className)}>
    {children}
  </div>
);

const zones: { value: ShippingZone; label: string }[] = [
  { value: 'inside_dhaka', label: 'ঢাকার ভিতরে' },
  { value: 'outside_dhaka', label: 'ঢাকার বাইরে' },
];

interface DeliveryAreaPickerProps {
  value: ShippingZone | null;
  onChange: (zone: ShippingZone) => void;
  rates?: Partial<Record<ShippingZone, number>>;
  error?: boolean;
  freeDelivery?: boolean;
}

/** Two side-by-side delivery boxes; the chosen one is coloured and ticked. */
export const DeliveryAreaPicker = ({ value, onChange, rates, error, freeDelivery = false }: DeliveryAreaPickerProps) => {
  const price = (zone: ShippingZone) => freeDelivery ? 'ফ্রি ডেলিভারি' : `৳${deliveryCost(zone, rates, false)}`;

  return (
    <div className="space-y-1.5">
      <span id="delivery-area-label" className="sr-only">ডেলিভারি এলাকা নির্বাচন করুন</span>
      <div role="radiogroup" aria-labelledby="delivery-area-label" className="grid grid-cols-2 gap-2.5 sm:gap-3">
        {zones.map(zone => {
          const isSelected = value === zone.value;
          return (
            <button
              key={zone.value}
              type="button"
              role="radio"
              aria-checked={isSelected}
              onClick={() => onChange(zone.value)}
              className={cn(
                'relative flex min-h-[56px] items-center gap-2.5 rounded-xl border-2 px-3 py-2 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
                isSelected
                  ? 'border-primary bg-primary/10 shadow-sm'
                  : cn('border-border bg-background hover:border-primary/40', error && 'border-destructive'),
              )}
            >
              <span
                className={cn(
                  'grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 transition-colors',
                  isSelected ? 'border-primary bg-primary text-primary-foreground' : 'border-muted-foreground/40 bg-background',
                )}
                aria-hidden
              >
                {isSelected && <Check className="h-3 w-3" strokeWidth={3} />}
              </span>
              <span className="flex min-w-0 flex-col leading-tight">
                <span className={cn('text-[15px] font-bold', isSelected ? 'text-primary' : 'text-foreground')}>{zone.label}</span>
                <span className={cn('mt-0.5 text-sm font-semibold', freeDelivery ? 'text-whatsapp' : 'text-muted-foreground')}>{price(zone.value)}</span>
              </span>
            </button>
          );
        })}
      </div>
      {error && <p className="text-xs text-destructive">অনুগ্রহ করে ঢাকার ভিতরে বা ঢাকার বাইরে নির্বাচন করুন</p>}
    </div>
  );
};
