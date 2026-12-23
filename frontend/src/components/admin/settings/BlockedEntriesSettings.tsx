import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';
import { format } from 'date-fns';
import { Ban, Loader2, Plus, Trash2 } from 'lucide-react';

interface BlockedEntry {
  id: string;
  type: string;
  value: string;
  reason: string | null;
  created_at: string;
}

const TYPE_LABELS: Record<string, string> = {
  phone: 'ফোন নম্বর',
  address: 'ঠিকানা',
  device: 'ডিভাইস',
};

/**
 * Manual block-list (phone / address / device) — a separate, simpler complement to the
 * automated courier-history fraud check in CheckCourierHistory.php. Both are enforced
 * together there (blocked_entries OR customers.is_blocked), so adding or removing a row
 * here takes effect on the very next checkout attempt — no deploy needed.
 */
const BlockedEntriesSettings = () => {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [type, setType] = useState('phone');
  const [value, setValue] = useState('');
  const [reason, setReason] = useState('');
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const { data: entries = [], isLoading } = useQuery({
    queryKey: ['admin-blocked-entries'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('blocked_entries')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data as BlockedEntry[];
    },
  });

  const addMutation = useMutation({
    mutationFn: async () => {
      const v = value.trim();
      if (!v) throw new Error('একটা মান দিন (ফোন নম্বর / ঠিকানা / ডিভাইস আইডি)');
      const { error } = await supabase
        .from('blocked_entries')
        .insert([{ type, value: v, reason: reason.trim() || null }]);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-blocked-entries'] });
      setValue('');
      setReason('');
      toast({ title: 'ব্লক করা হয়েছে' });
    },
    onError: (error: Error) => {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('blocked_entries').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-blocked-entries'] });
      toast({ title: 'আনব্লক করা হয়েছে' });
      setDeleteId(null);
    },
    onError: (error: Error) => {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    },
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Ban className="h-5 w-5" />
          Blocked Entries
        </CardTitle>
        <CardDescription>
          কোনো ফোন নম্বর, ঠিকানা বা ডিভাইস ম্যানুয়ালি ব্লক করুন — এরপর স্টোরফ্রন্ট, ল্যান্ডিং পেজ বা POS, যেকোনো
          জায়গা থেকে চেকআউটের সময় স্বয়ংক্রিয়ভাবে প্রত্যাখ্যাত হবে। রিসেলার প্রোডাক্ট-প্রাইসিং বা প্রফিট হিসাবের
          সাথে এর কোনো সম্পর্ক নেই।
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="flex flex-wrap items-end gap-3 rounded-lg border p-4">
          <div className="space-y-1.5">
            <Label>ধরন</Label>
            <Select value={type} onValueChange={setType}>
              <SelectTrigger className="w-[150px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="phone">ফোন নম্বর</SelectItem>
                <SelectItem value="address">ঠিকানা</SelectItem>
                <SelectItem value="device">ডিভাইস</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 min-w-[200px] flex-1">
            <Label>মান</Label>
            <Input value={value} onChange={(e) => setValue(e.target.value)} placeholder="যেমন: 01700000000" />
          </div>
          <div className="space-y-1.5 min-w-[220px] flex-1">
            <Label>কারণ (ঐচ্ছিক)</Label>
            <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="কারণ লিখুন" />
          </div>
          <Button onClick={() => addMutation.mutate()} disabled={addMutation.isPending}>
            {addMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}
            ব্লক করুন
          </Button>
        </div>

        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>ধরন</TableHead>
                <TableHead>মান</TableHead>
                <TableHead>কারণ</TableHead>
                <TableHead>তারিখ</TableHead>
                <TableHead className="text-right">অ্যাকশন</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow><TableCell colSpan={5} className="text-center py-8"><Loader2 className="h-6 w-6 animate-spin mx-auto" /></TableCell></TableRow>
              ) : entries.length === 0 ? (
                <TableRow><TableCell colSpan={5} className="text-center py-8 text-muted-foreground">কোনো ব্লক করা এন্ট্রি নেই</TableCell></TableRow>
              ) : (
                entries.map((entry) => (
                  <TableRow key={entry.id}>
                    <TableCell><Badge variant="outline">{TYPE_LABELS[entry.type] || entry.type}</Badge></TableCell>
                    <TableCell className="font-medium">{entry.value}</TableCell>
                    <TableCell className="text-muted-foreground">{entry.reason || '-'}</TableCell>
                    <TableCell className="text-muted-foreground">{format(new Date(entry.created_at), 'dd MMM yyyy, HH:mm')}</TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setDeleteId(entry.id)}
                        disabled={deleteMutation.isPending && deleteId === entry.id}
                      >
                        {deleteMutation.isPending && deleteId === entry.id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Trash2 className="h-4 w-4 text-destructive" />
                        )}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
        {deleteId && (
          <div className="flex items-center justify-between rounded-lg border border-destructive/30 bg-destructive/5 p-3">
            <span className="text-sm">এই এন্ট্রিটা আনব্লক করতে চান?</span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => setDeleteId(null)}>বাতিল</Button>
              <Button variant="destructive" size="sm" onClick={() => deleteMutation.mutate(deleteId)}>আনব্লক করুন</Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default BlockedEntriesSettings;
