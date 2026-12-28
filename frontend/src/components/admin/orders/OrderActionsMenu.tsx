import { Copy, Eye, FileText, MessageCircle, MoreVertical, Phone, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

/**
 * One ⋮ menu per order row: view details, call/WhatsApp the customer, copy the phone number,
 * print the invoice (opens the order-details dialog with the print view ready), and delete.
 * Keeps the row from needing a separate icon button per action.
 */
export default function OrderActionsMenu({
  orderNumber, customerPhone, onView, onPrintInvoice, onDelete,
}: {
  orderNumber: string | number | null;
  customerPhone?: string | null;
  onView: () => void;
  onPrintInvoice: () => void;
  onDelete: () => void;
}) {
  const phoneHref = customerPhone ? customerPhone.replace(/\s+/g, '') : '';
  const waHref = phoneHref ? `https://wa.me/${phoneHref.replace(/^0/, '880')}` : '';

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Order ${orderNumber} : more actions`}>
          <MoreVertical className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="text-xs text-muted-foreground">Order #{orderNumber}</DropdownMenuLabel>
        <DropdownMenuItem onSelect={onView}><Eye className="mr-2 h-4 w-4" />View details</DropdownMenuItem>
        {phoneHref && (
          <DropdownMenuItem asChild><a href={`tel:${phoneHref}`}><Phone className="mr-2 h-4 w-4" />Call customer</a></DropdownMenuItem>
        )}
        {waHref && (
          <DropdownMenuItem asChild>
            <a href={waHref} target="_blank" rel="noreferrer"><MessageCircle className="mr-2 h-4 w-4 text-green-600" />Message on WhatsApp</a>
          </DropdownMenuItem>
        )}
        {customerPhone && (
          <DropdownMenuItem onSelect={() => { navigator.clipboard?.writeText(customerPhone); }}>
            <Copy className="mr-2 h-4 w-4" />Copy phone number
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onPrintInvoice}><FileText className="mr-2 h-4 w-4" />Print invoice</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onDelete} className="text-red-600 focus:text-red-600"><Trash2 className="mr-2 h-4 w-4" />Move to trash</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
