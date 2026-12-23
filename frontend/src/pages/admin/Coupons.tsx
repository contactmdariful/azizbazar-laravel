import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import AdminLayout from '@/components/admin/AdminLayout';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

interface Coupon {
  id: string;
  code: string;
  discount_type: 'percent' | 'fixed';
  value: number;
  min_subtotal: number | null;
  max_discount: number | null;
  usage_limit: number | null;
  used_count: number;
  is_active: boolean;
  note: string | null;
}

async function call(action: string, body: Record<string, unknown> = {}) {
  const { data, error } = await (supabase as any).functions.invoke('coupons', { body: { action, ...body } });
  if (error) throw error;
  return data;
}

const emptyForm = {
  code: '',
  discount_type: 'percent' as 'percent' | 'fixed',
  value: '',
  min_subtotal: '',
  max_discount: '',
  usage_limit: '',
  note: '',
};

const Coupons = () => {
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Coupon | null>(null);
  const [form, setForm] = useState(emptyForm);
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['admin-coupons'],
    queryFn: () => call('list'),
  });
  const coupons: Coupon[] = data?.coupons ?? [];

  const toggleMutation = useMutation({
    mutationFn: ({ id, is_active }: { id: string; is_active: boolean }) => call('update', { id, is_active }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin-coupons'] }),
    onError: () => toast.error('কুপন আপডেট করা যায়নি'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => call('delete', { id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-coupons'] });
      toast.success('কুপন মুছে ফেলা হয়েছে');
    },
    onError: () => toast.error('কুপন মুছে ফেলা যায়নি'),
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const body: Record<string, unknown> = {
        code: form.code,
        discount_type: form.discount_type,
        value: Number(form.value),
        min_subtotal: form.min_subtotal === '' ? null : Number(form.min_subtotal),
        max_discount: form.max_discount === '' ? null : Number(form.max_discount),
        usage_limit: form.usage_limit === '' ? null : Number(form.usage_limit),
        note: form.note || null,
      };
      if (editing) { return call('update', { id: editing.id, ...body }); }
      return call('create', body);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-coupons'] });
      toast.success(editing ? 'কুপন আপডেট হয়েছে' : 'কুপন তৈরি হয়েছে');
      closeForm();
    },
    onError: (e: any) => toast.error(e?.message || 'সংরক্ষণ করা যায়নি'),
  });

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setFormOpen(true);
  };

  const openEdit = (c: Coupon) => {
    setEditing(c);
    setForm({
      code: c.code,
      discount_type: c.discount_type,
      value: String(c.value),
      min_subtotal: c.min_subtotal === null ? '' : String(c.min_subtotal),
      max_discount: c.max_discount === null ? '' : String(c.max_discount),
      usage_limit: c.usage_limit === null ? '' : String(c.usage_limit),
      note: c.note || '',
    });
    setFormOpen(true);
  };

  const closeForm = () => {
    setFormOpen(false);
    setEditing(null);
    setForm(emptyForm);
  };

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">কুপন / ডিসকাউন্ট কোড</h1>
            <p className="text-muted-foreground">
              কাস্টমার সরাসরি ওয়েবসাইট থেকে অর্ডার করার সময় এই কোডগুলো ব্যবহার করতে পারবে। রিসেলার অর্ডারে কুপন প্রযোজ্য না।
            </p>
          </div>
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4 mr-2" />
            নতুন কুপন
          </Button>
        </div>

        <div className="border rounded-lg">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>কোড</TableHead>
                <TableHead>ছাড়</TableHead>
                <TableHead>শর্ত</TableHead>
                <TableHead>ব্যবহৃত</TableHead>
                <TableHead>স্ট্যাটাস</TableHead>
                <TableHead className="text-right">অ্যাকশন</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow><TableCell colSpan={6} className="text-center py-8">লোড হচ্ছে...</TableCell></TableRow>
              ) : coupons.length === 0 ? (
                <TableRow><TableCell colSpan={6} className="text-center py-8 text-muted-foreground">কোনো কুপন নেই — প্রথমটা যোগ করুন।</TableCell></TableRow>
              ) : (
                coupons.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="font-mono font-medium">{c.code}</TableCell>
                    <TableCell>{c.discount_type === 'percent' ? `${c.value}%` : `৳${c.value}`}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {c.min_subtotal ? `ন্যূনতম ৳${c.min_subtotal}` : '-'}
                      {c.max_discount ? ` · সর্বোচ্চ ৳${c.max_discount}` : ''}
                    </TableCell>
                    <TableCell>{c.used_count}{c.usage_limit ? ` / ${c.usage_limit}` : ''}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Switch
                          checked={c.is_active}
                          onCheckedChange={(checked) => toggleMutation.mutate({ id: c.id, is_active: checked })}
                        />
                        <Badge variant={c.is_active ? 'default' : 'secondary'}>{c.is_active ? 'সক্রিয়' : 'নিষ্ক্রিয়'}</Badge>
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-2">
                        <Button variant="ghost" size="sm" onClick={() => openEdit(c)}><Pencil className="h-4 w-4" /></Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-destructive hover:text-destructive"
                          onClick={() => { if (confirm('এই কুপনটি মুছে ফেলতে চান?')) deleteMutation.mutate(c.id); }}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      <Dialog open={formOpen} onOpenChange={(open) => (open ? setFormOpen(true) : closeForm())}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? 'কুপন এডিট করুন' : 'নতুন কুপন'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>কোড</Label>
              <Input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} placeholder="EID50" />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>ছাড়ের ধরন</Label>
                <Select value={form.discount_type} onValueChange={(v: 'percent' | 'fixed') => setForm({ ...form, discount_type: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="percent">শতাংশ (%)</SelectItem>
                    <SelectItem value="fixed">নির্দিষ্ট টাকা (৳)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>মান</Label>
                <Input type="number" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>ন্যূনতম সাবটোটাল (ঐচ্ছিক)</Label>
                <Input type="number" value={form.min_subtotal} onChange={(e) => setForm({ ...form, min_subtotal: e.target.value })} />
              </div>
              <div>
                <Label>সর্বোচ্চ ছাড় (ঐচ্ছিক)</Label>
                <Input type="number" value={form.max_discount} onChange={(e) => setForm({ ...form, max_discount: e.target.value })} />
              </div>
            </div>
            <div>
              <Label>ব্যবহারের সীমা (ঐচ্ছিক)</Label>
              <Input type="number" value={form.usage_limit} onChange={(e) => setForm({ ...form, usage_limit: e.target.value })} />
            </div>
            <div>
              <Label>নোট (ঐচ্ছিক)</Label>
              <Input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={closeForm}>বাতিল</Button>
            <Button onClick={() => saveMutation.mutate()} disabled={!form.code || !form.value || saveMutation.isPending}>
              {editing ? 'আপডেট করুন' : 'তৈরি করুন'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AdminLayout>
  );
};

export default Coupons;
