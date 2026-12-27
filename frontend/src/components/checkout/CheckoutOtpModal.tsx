import WhatsAppCodeButton from '@/components/common/WhatsAppCodeButton';
import { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@/components/ui/input-otp';
import { supabase } from '@/integrations/supabase/client';
import { Loader2, ShieldCheck, Phone } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';

interface CheckoutOtpModalProps {
  open: boolean;
  onClose: () => void;
  onVerified: () => void;
  phone: string;
}

const CheckoutOtpModal = ({ open, onClose, onVerified, phone }: CheckoutOtpModalProps) => {
  const [otp, setOtp] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [otpSent, setOtpSent] = useState(false);
  const [waAvailable, setWaAvailable] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  // Send OTP when modal opens
  useEffect(() => {
    if (open && phone && !otpSent) {
      sendOtp();
    }
  }, [open, phone]);

  // Cooldown timer
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => setCooldown(c => c - 1), 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  // Reset state when modal closes
  useEffect(() => {
    if (!open) {
      setOtp('');
      setError(null);
      setOtpSent(false);
    }
  }, [open]);

  const sendOtp = async () => {
    setIsSending(true);
    setError(null);
    try {
      const { data, error: fnError } = await supabase.functions.invoke('customer-auth', {
        body: { action: 'send-otp', phone },
      });
      
      if (fnError) {
        // Try to parse error body
        try {
          const errBody = fnError.context ? await fnError.context.json() : null;
          throw new Error(errBody?.error || fnError.message);
        } catch (e: any) {
          if (e?.message) throw e;
          throw new Error(fnError.message);
        }
      }
      
      if (data?.error) throw new Error(data.error);
      
      setOtpSent(true);
      setWaAvailable(!!data?.whatsapp_available);
      setCooldown(60);
    } catch (err: any) {
      setError(err?.message || 'OTP পাঠাতে ব্যর্থ হয়েছে');
    } finally {
      setIsSending(false);
    }
  };

  const verifyOtp = async () => {
    if (otp.length !== 6) {
      setError('৬ ডিজিটের OTP দিন');
      return;
    }
    
    setIsVerifying(true);
    setError(null);
    try {
      const { data, error: fnError } = await supabase.functions.invoke('customer-auth', {
        body: { action: 'verify-checkout-otp', phone, otp },
      });
      
      if (fnError) {
        try {
          const errBody = fnError.context ? await fnError.context.json() : null;
          throw new Error(errBody?.error || fnError.message);
        } catch (e: any) {
          if (e?.message) throw e;
          throw new Error(fnError.message);
        }
      }
      
      if (data?.error) throw new Error(data.error);
      
      if (data?.success) {
        onVerified();
      } else {
        throw new Error('OTP যাচাই ব্যর্থ');
      }
    } catch (err: any) {
      setError(err?.message || 'OTP যাচাই ব্যর্থ হয়েছে');
      setOtp('');
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-primary" />
            ফোন নম্বর যাচাই করুন
          </DialogTitle>
          <DialogDescription>
            আপনার প্রথম অর্ডারের জন্য ফোন নম্বর ভেরিফাই করা প্রয়োজন
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Phone display */}
          <div className="flex items-center gap-2 p-3 rounded-lg bg-muted/50">
            <Phone className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-medium">{phone}</span>
          </div>

          {otpSent && (
            <>
              <p className="text-sm text-muted-foreground text-center">
                আপনার নম্বরে ৬ ডিজিটের কোড পাঠানো হয়েছে
              </p>

              {/* OTP Input */}
              <div className="flex justify-center">
                <InputOTP
                  maxLength={6}
                  value={otp}
                  onChange={setOtp}
                >
                  <InputOTPGroup>
                    <InputOTPSlot index={0} />
                    <InputOTPSlot index={1} />
                    <InputOTPSlot index={2} />
                    <InputOTPSlot index={3} />
                    <InputOTPSlot index={4} />
                    <InputOTPSlot index={5} />
                  </InputOTPGroup>
                </InputOTP>
              </div>
            </>
          )}

          {/* Error */}
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          {/* Actions */}
          <div className="space-y-2">
            {otpSent ? (
              <>
                <Button
                  className="w-full"
                  onClick={verifyOtp}
                  disabled={isVerifying || otp.length !== 6}
                >
                  {isVerifying ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      যাচাই হচ্ছে...
                    </>
                  ) : (
                    'যাচাই করুন'
                  )}
                </Button>
                <WhatsAppCodeButton phone={phone} available={waAvailable} />
                <Button
                  variant="ghost"
                  className="w-full text-sm"
                  onClick={sendOtp}
                  disabled={isSending || cooldown > 0}
                >
                  {isSending ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : cooldown > 0 ? (
                    `পুনরায় পাঠান (${cooldown}s)`
                  ) : (
                    'পুনরায় OTP পাঠান'
                  )}
                </Button>
              </>
            ) : (
              <Button
                className="w-full"
                onClick={sendOtp}
                disabled={isSending}
              >
                {isSending ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    OTP পাঠানো হচ্ছে...
                  </>
                ) : (
                  'OTP পাঠান'
                )}
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default CheckoutOtpModal;
