import { Navigate, useLocation } from 'react-router-dom';

/** Old Pickup/Returns/Report addresses now open the matching tab inside Orders. */
const OrdersViewRedirect = ({ view }: { view: string }) => {
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  params.set('view', view);
  return <Navigate to={`/admin/orders?${params.toString()}`} replace />;
};

export default OrdersViewRedirect;
