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
  phone: 'Phone number',
  address: 'Address',
  device: 'Device',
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
      if (!v) throw new Error('Enter a value (phone number / address / device ID)');
      const { error } = await supabase
        .from('blocked_entries')
        .insert([{ type, value: v, reason: reason.trim() || null }]);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-blocked-entries'] });
      setValue('');
      setReason('');
      toast({ title: 'Blocked' });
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
      toast({ title: 'Unblocked' });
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
          Block a phone number, address or device by hand — checkout from the storefront, a landing page or
          POS is then refused automatically. It has no effect on reseller product pricing or profit
          calculations.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="flex flex-wrap items-end gap-3 rounded-lg border p-4">
          <div className="space-y-1.5">
            <Label>Type</Label>
            <Select value={type} onValueChange={setType}>
              <SelectTrigger className="w-[150px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="phone">Phone number</SelectItem>
                <SelectItem value="address">Address</SelectItem>
                <SelectItem value="device">Device</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 min-w-[200px] flex-1">
            <Label>Value</Label>
            <Input value={value} onChange={(e) => setValue(e.target.value)} placeholder="e.g. 01700000000" />
          </div>
          <div className="space-y-1.5 min-w-[220px] flex-1">
            <Label>Reason (optional)</Label>
            <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Write the reason" />
          </div>
          <Button onClick={() => addMutation.mutate()} disabled={addMutation.isPending}>
            {addMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}
            Block
          </Button>
        </div>

        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Type</TableHead>
                <TableHead>Value</TableHead>
                <TableHead>Reason</TableHead>
                <TableHead>Date</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow><TableCell colSpan={5} className="text-center py-8"><Loader2 className="h-6 w-6 animate-spin mx-auto" /></TableCell></TableRow>
              ) : entries.length === 0 ? (
                <TableRow><TableCell colSpan={5} className="text-center py-8 text-muted-foreground">No blocked entries</TableCell></TableRow>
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
            <span className="text-sm">Unblock this entry?</span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => setDeleteId(null)}>Cancel</Button>
              <Button variant="destructive" size="sm" onClick={() => deleteMutation.mutate(deleteId)}>Unblock</Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default BlockedEntriesSettings;
