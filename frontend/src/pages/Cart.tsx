import { Link } from 'react-router-dom';
import { ShoppingCart, Trash2, Plus, Minus, ShoppingBag, Cpu } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useCart } from '@/contexts/CartContext';
import Layout from '@/components/layout/Layout';


const Cart = () => {
  const { items, removeItem, updateQuantity, getCartTotal, clearCart, setCheckoutOpen } = useCart();
  const cartTotal = getCartTotal();

  return (
    <Layout>
      
      <div className="container mx-auto px-4 py-6 pb-24 min-h-[60vh]">
        <h1 className="text-xl font-bold mb-4 flex items-center gap-2">
          <ShoppingCart className="h-5 w-5" />
          Shopping Cart
        </h1>

        {items.length > 0 ? (
          <>
            <div className="space-y-3">
              {items.map((item) => (
                <div
                  key={`${item.productId}-${item.size}-${item.color || ''}`}
                  className="flex gap-3 p-3 rounded-lg border bg-card"
                >
                  {item.imageUrl ? (
                    <img
                      src={item.imageUrl}
                      alt={item.productName}
                      className="w-20 h-20 object-cover rounded-md border shrink-0"
                    />
                  ) : (
                    <div className="w-20 h-20 bg-muted rounded-md border flex items-center justify-center shrink-0">
                      <Cpu className="h-8 w-8 text-muted-foreground/30" />
                    </div>
                  )}

                  <div className="flex-1 min-w-0 space-y-1">
                    <h3 className="font-medium text-sm line-clamp-2">{item.productName}</h3>
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <span>Variant: {item.size}</span>
                      {item.color && (
                        <span className="flex items-center gap-1">
                          <span
                            className="w-3 h-3 rounded-full border"
                            style={{ backgroundColor: item.colorHex || '#ccc' }}
                          />
                          {item.color}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between">
                      <div className="flex items-center border rounded bg-background">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          onClick={() => updateQuantity(item.productId, item.size, item.quantity - 1, item.color)}
                        >
                          <Minus className="h-3 w-3" />
                        </Button>
                        <span className="w-8 text-center text-sm font-medium">{item.quantity}</span>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          onClick={() => updateQuantity(item.productId, item.size, item.quantity + 1, item.color)}
                        >
                          <Plus className="h-3 w-3" />
                        </Button>
                      </div>
                      <span className="font-semibold text-primary">৳{item.price * item.quantity}</span>
                    </div>
                  </div>

                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-destructive hover:text-destructive hover:bg-destructive/10 shrink-0 self-start"
                    onClick={() => removeItem(item.productId, item.size, item.color)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>

            <div className="flex justify-end mt-2">
              <Button
                variant="ghost"
                size="sm"
                className="text-xs text-muted-foreground hover:text-destructive"
                onClick={clearCart}
              >
                Clear All
              </Button>
            </div>

            <div className="fixed bottom-16 left-0 right-0 z-40 bg-background/95 backdrop-blur-md border-t p-4 md:static md:mt-6 md:bg-transparent md:border-t-0 md:p-0">
              <div className="flex items-center justify-between mb-3">
                <span className="text-muted-foreground">Subtotal</span>
                <span className="text-xl font-bold">৳{cartTotal}</span>
              </div>
              <Button className="w-full" size="lg" onClick={() => setCheckoutOpen(true)}>
                Proceed to Checkout
              </Button>
            </div>
          </>
        ) : (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <ShoppingBag className="h-16 w-16 text-muted-foreground/30 mb-4" />
            <h2 className="text-lg font-semibold mb-1">Your cart is empty</h2>
            <p className="text-muted-foreground text-sm mb-6">Add your favorite products</p>
            <Link to="/shop">
              <Button>Start Shopping</Button>
            </Link>
          </div>
        )}
      </div>
    </Layout>
  );
};

export default Cart;
