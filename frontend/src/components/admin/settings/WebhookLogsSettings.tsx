import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ScrollArea } from '@/components/ui/scroll-area';
import { format } from 'date-fns';
import {
  RefreshCw,
  Search,
  Eye,
  CheckCircle,
  XCircle,
  AlertCircle,
  Clock,
  Webhook,
} from 'lucide-react';

interface WebhookLog {
  id: string;
  courier_code: string;
  payload: Record<string, unknown>;
  order_id: string | null;
  order_number: string | null;
  status_received: string | null;
  status_mapped: string | null;
  processing_result: string;
  error_message: string | null;
  request_headers: Record<string, string> | null;
  response_sent: Record<string, unknown> | null;
  ip_address: string | null;
  processed_at: string | null;
  created_at: string;
}

const WebhookLogsSettings = () => {
  const [searchTerm, setSearchTerm] = useState('');
  const [courierFilter, setCourierFilter] = useState<string>('all');
  const [resultFilter, setResultFilter] = useState<string>('all');
  const [selectedLog, setSelectedLog] = useState<WebhookLog | null>(null);

  const { data: logs, isLoading, refetch } = useQuery({
    queryKey: ['webhook-logs', courierFilter, resultFilter],
    queryFn: async () => {
      let query = supabase
        .from('webhook_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100);

      if (courierFilter !== 'all') {
        query = query.eq('courier_code', courierFilter);
      }
      if (resultFilter !== 'all') {
        query = query.eq('processing_result', resultFilter);
      }

      const { data, error } = await query;
      if (error) throw error;
      return data as WebhookLog[];
    },
  });

  const filteredLogs = logs?.filter((log) => {
    if (!searchTerm) return true;
    const search = searchTerm.toLowerCase();
    return (
      log.order_number?.toLowerCase().includes(search) ||
      log.courier_code.toLowerCase().includes(search) ||
      log.status_received?.toLowerCase().includes(search) ||
      log.ip_address?.toLowerCase().includes(search)
    );
  });

  const getResultBadge = (result: string) => {
    switch (result) {
      case 'success':
        return (
          <Badge className="bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200">
            <CheckCircle className="mr-1 h-3 w-3" />
            Success
          </Badge>
        );
      case 'error':
        return (
          <Badge variant="destructive">
            <XCircle className="mr-1 h-3 w-3" />
            Error
          </Badge>
        );
      case 'no_change':
        return (
          <Badge variant="secondary">
            <Clock className="mr-1 h-3 w-3" />
            No Change
          </Badge>
        );
      case 'order_not_found':
        return (
          <Badge variant="outline" className="text-amber-600 border-amber-600">
            <AlertCircle className="mr-1 h-3 w-3" />
            Not Found
          </Badge>
        );
      default:
        return <Badge variant="outline">{result}</Badge>;
    }
  };

  const getCourierBadge = (code: string) => {
    const colors: Record<string, string> = {
      pathao: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200',
      steadfast: 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200',
      redx: 'bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-200',
      unknown: 'bg-gray-100 text-gray-800 dark:bg-gray-900 dark:text-gray-200',
    };
    return (
      <Badge className={colors[code] || colors.unknown}>
        {code.charAt(0).toUpperCase() + code.slice(1)}
      </Badge>
    );
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Webhook className="h-5 w-5" />
              Webhook Logs
            </CardTitle>
            <CardDescription>
              Track and debug incoming courier status updates
            </CardDescription>
          </div>
          <Button variant="outline" onClick={() => refetch()}>
            <RefreshCw className="mr-2 h-4 w-4" />
            Refresh
          </Button>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Filters */}
          <div className="flex flex-wrap gap-4">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search by order number, courier, status..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9"
              />
            </div>
            <Select value={courierFilter} onValueChange={setCourierFilter}>
              <SelectTrigger className="w-[150px]">
                <SelectValue placeholder="Courier" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Couriers</SelectItem>
                <SelectItem value="pathao">Pathao</SelectItem>
                <SelectItem value="steadfast">Steadfast</SelectItem>
                <SelectItem value="redx">RedX</SelectItem>
                <SelectItem value="unknown">Unknown</SelectItem>
              </SelectContent>
            </Select>
            <Select value={resultFilter} onValueChange={setResultFilter}>
              <SelectTrigger className="w-[150px]">
                <SelectValue placeholder="Result" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Results</SelectItem>
                <SelectItem value="success">Success</SelectItem>
                <SelectItem value="error">Error</SelectItem>
                <SelectItem value="no_change">No Change</SelectItem>
                <SelectItem value="order_not_found">Not Found</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Logs Table */}
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Time</TableHead>
                  <TableHead>Courier</TableHead>
                  <TableHead>Order</TableHead>
                  <TableHead>Status Received</TableHead>
                  <TableHead>Mapped To</TableHead>
                  <TableHead>Result</TableHead>
                  <TableHead>IP Address</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center py-8">
                      Loading logs...
                    </TableCell>
                  </TableRow>
                ) : filteredLogs?.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center py-8">
                      No webhook logs found
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredLogs?.map((log) => (
                    <TableRow key={log.id}>
                      <TableCell className="whitespace-nowrap">
                        {format(new Date(log.created_at), 'MMM d, HH:mm:ss')}
                      </TableCell>
                      <TableCell>{getCourierBadge(log.courier_code)}</TableCell>
                      <TableCell>
                        {log.order_number ? (
                          <span className="font-mono text-sm">{log.order_number}</span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell>
                        {log.status_received || (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell>
                        {log.status_mapped ? (
                          <Badge variant="outline">{log.status_mapped}</Badge>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell>{getResultBadge(log.processing_result)}</TableCell>
                      <TableCell className="font-mono text-xs">
                        {log.ip_address || '—'}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setSelectedLog(log)}
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Detail Modal */}
      <Dialog open={!!selectedLog} onOpenChange={() => setSelectedLog(null)}>
        <DialogContent className="max-w-3xl max-h-[90vh]">
          <DialogHeader>
            <DialogTitle>Webhook Log Details</DialogTitle>
          </DialogHeader>
          {selectedLog && (
            <ScrollArea className="max-h-[70vh]">
              <div className="space-y-4 pr-4">
                {/* Summary */}
                <div className="grid grid-cols-2 gap-4 p-4 bg-muted rounded-lg">
                  <div>
                    <p className="text-sm text-muted-foreground">Courier</p>
                    <p className="font-medium">
                      {selectedLog.courier_code.charAt(0).toUpperCase() +
                        selectedLog.courier_code.slice(1)}
                    </p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Result</p>
                    {getResultBadge(selectedLog.processing_result)}
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Order</p>
                    <p className="font-mono">{selectedLog.order_number || 'N/A'}</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Received At</p>
                    <p>
                      {format(
                        new Date(selectedLog.created_at),
                        'MMM d, yyyy HH:mm:ss'
                      )}
                    </p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Status Received</p>
                    <p>{selectedLog.status_received || 'N/A'}</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Mapped To</p>
                    <p>{selectedLog.status_mapped || 'N/A'}</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">IP Address</p>
                    <p className="font-mono">{selectedLog.ip_address || 'N/A'}</p>
                  </div>
                  {selectedLog.error_message && (
                    <div className="col-span-2">
                      <p className="text-sm text-muted-foreground">Error Message</p>
                      <p className="text-destructive">{selectedLog.error_message}</p>
                    </div>
                  )}
                </div>

                {/* Payload */}
                <div>
                  <h4 className="font-medium mb-2">Request Payload</h4>
                  <pre className="p-4 bg-muted rounded-lg text-xs overflow-x-auto">
                    {JSON.stringify(selectedLog.payload, null, 2)}
                  </pre>
                </div>

                {/* Headers */}
                {selectedLog.request_headers && (
                  <div>
                    <h4 className="font-medium mb-2">Request Headers</h4>
                    <pre className="p-4 bg-muted rounded-lg text-xs overflow-x-auto">
                      {JSON.stringify(selectedLog.request_headers, null, 2)}
                    </pre>
                  </div>
                )}

                {/* Response */}
                {selectedLog.response_sent && (
                  <div>
                    <h4 className="font-medium mb-2">Response Sent</h4>
                    <pre className="p-4 bg-muted rounded-lg text-xs overflow-x-auto">
                      {JSON.stringify(selectedLog.response_sent, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            </ScrollArea>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default WebhookLogsSettings;
