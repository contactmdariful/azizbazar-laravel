import ResellerSupport from '@/pages/admin/ResellerSupport';

/** This reseller's tickets, the same inbox filtered to them. */
export default function TicketsTab({ id }: { id: string }) {
  return <ResellerSupport resellerId={id} />;
}
