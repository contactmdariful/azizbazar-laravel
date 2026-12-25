import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { MapPin, Pencil } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';

/** District → division (Bangladesh's 8 divisions), for the courier/geo picker below. */
const DIVISIONS: Record<string, string[]> = {
  dhaka: ['dhaka', 'faridpur', 'gazipur', 'gopalganj', 'kishoreganj', 'madaripur', 'manikganj', 'munshiganj', 'narayanganj', 'narsingdi', 'rajbari', 'shariatpur', 'tangail'],
  chattogram: ['bandarban', 'brahmanbaria', 'chandpur', 'chattogram', 'cumilla', 'coxsbazar', 'feni', 'khagrachhari', 'lakshmipur', 'noakhali', 'rangamati'],
  rajshahi: ['bogura', 'joypurhat', 'naogaon', 'natore', 'chapainawabganj', 'pabna', 'rajshahi', 'sirajganj'],
  khulna: ['bagerhat', 'chuadanga', 'jashore', 'jhenaidah', 'khulna', 'kushtia', 'magura', 'meherpur', 'narail', 'satkhira'],
  barishal: ['barguna', 'barishal', 'bhola', 'jhalokathi', 'patuakhali', 'pirojpur'],
  sylhet: ['habiganj', 'moulvibazar', 'sunamganj', 'sylhet'],
  rangpur: ['dinajpur', 'gaibandha', 'kurigram', 'lalmonirhat', 'nilphamari', 'panchagarh', 'rangpur', 'thakurgaon'],
  mymensingh: ['jamalpur', 'mymensingh', 'netrokona', 'sherpur'],
};
export const GEO_DISTRICTS = Object.entries(DIVISIONS)
  .flatMap(([div, list]) => list.map((d) => ({ d, div })))
  .sort((a, b) => a.d.localeCompare(b.d));
const cap = (s?: string | null) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '—');

/** Pure so it's unit-testable without mounting the component. */
export function divisionFor(district: string): string | null {
  return GEO_DISTRICTS.find((x) => x.d === district)?.div ?? null;
}
export function isValidGeoPostcode(pc: string): boolean {
  return pc === '' || /^\d{4}$/.test(pc);
}

type GeoOrder = {
  id: string;
  geo_division?: string | null;
  geo_district?: string | null;
  geo_upazila?: string | null;
  geo_postcode?: string | null;
  geo_confidence?: number | null;
  geo_source?: string | null;
};

/**
 * Admin → Order details → Place (division/district/thana/postcode), ported from Zabely's
 * OrderGeoPanel.tsx. Staff can record or correct the customer's place for courier-booking
 * context; this is additive and read by nothing else yet (no automatic address-parsing, no
 * Meta-matching wiring — both deliberately out of scope for this pass).
 */
export default function OrderGeoPanel({ order }: { order: GeoOrder }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [district, setDistrict] = useState(order.geo_district ?? '');
  const [area, setArea] = useState(order.geo_upazila ?? '');
  const [postcode, setPostcode] = useState(order.geo_postcode ?? '');

  const confidence = order.geo_source === 'admin' ? 1 : Number(order.geo_confidence ?? 0);
  const tone = !order.geo_district
    ? 'bg-red-100 text-red-800'
    : confidence >= 0.85 ? 'bg-emerald-100 text-emerald-800'
    : confidence >= 0.6 ? 'bg-amber-100 text-amber-800' : 'bg-red-100 text-red-800';
  const label = order.geo_source === 'admin'
    ? 'Checked by staff'
    : !order.geo_district ? 'Not set' : confidence >= 0.85 ? 'Sure' : confidence >= 0.6 ? 'Likely' : 'Guess';

  const save = useMutation({
    mutationFn: async () => {
      const pc = postcode.trim();
      if (!isValidGeoPostcode(pc)) throw new Error('Postcode must be 4 digits');
      const { error } = await supabase
        .from('orders')
        .update({
          geo_district: district || null,
          geo_division: district ? divisionFor(district) : null,
          geo_upazila: area.trim().toLowerCase() || null,
          geo_postcode: pc || null,
          geo_confidence: district ? 1 : null,
          geo_source: 'admin',
        } as never)
        .eq('id', order.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: 'Place saved' });
      setEditing(false);
      queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      queryClient.invalidateQueries({ queryKey: ['admin-order', order.id] });
    },
    onError: (e: Error) => toast({ title: 'Error', description: e.message, variant: 'destructive' }),
  });

  return (
    <Card data-order-geo>
      <CardContent className="space-y-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-semibold text-sm">
            <MapPin className="h-4 w-4" />Place (for courier)
          </div>
          <div className="flex items-center gap-2">
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${tone}`}>{label}</span>
            {!editing && (
              <Button size="sm" variant="ghost" className="gap-1 h-7" onClick={() => setEditing(true)}>
                <Pencil className="h-3.5 w-3.5" />Edit
              </Button>
            )}
          </div>
        </div>
        {!editing ? (
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
            <div><dt className="text-muted-foreground">Division</dt><dd>{cap(order.geo_division)}</dd></div>
            <div><dt className="text-muted-foreground">District</dt><dd>{cap(order.geo_district)}</dd></div>
            <div><dt className="text-muted-foreground">Thana / upazila</dt><dd>{cap(order.geo_upazila)}</dd></div>
            <div><dt className="text-muted-foreground">Postcode</dt><dd>{order.geo_postcode || '—'}</dd></div>
          </dl>
        ) : (
          <div className="grid gap-2 sm:grid-cols-4">
            <select
              aria-label="District"
              className="h-10 rounded-md border bg-background px-2 text-sm"
              value={district}
              onChange={(e) => setDistrict(e.target.value)}
            >
              <option value="">District…</option>
              {GEO_DISTRICTS.map((x) => <option key={x.d} value={x.d}>{cap(x.d)}</option>)}
            </select>
            <Input aria-label="Thana or upazila" placeholder="Thana / upazila" value={area} onChange={(e) => setArea(e.target.value)} />
            <Input aria-label="Postcode" placeholder="Postcode" inputMode="numeric" maxLength={4} value={postcode} onChange={(e) => setPostcode(e.target.value)} />
            <div className="flex gap-2">
              <Button size="sm" onClick={() => save.mutate()} disabled={save.isPending}>Save</Button>
              <Button size="sm" variant="outline" onClick={() => setEditing(false)}>Cancel</Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
