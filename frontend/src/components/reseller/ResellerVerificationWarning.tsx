import { AlertTriangle } from 'lucide-react';
import { hasUnverifiedContacts } from './reseller-utils';

export default function ResellerVerificationWarning({ reseller }: { reseller: any }) {
  if (!hasUnverifiedContacts(reseller)) return null;
  const contacts = [!reseller.phone_verified_at && 'phone number', !reseller.email_verified_at && 'email address'].filter(Boolean).join(' and ');
  return <div role="alert" className="flex items-start gap-3 rounded-md border border-destructive/30 bg-destructive/10 p-4 text-destructive">
    <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
    <div className="min-w-0"><p className="font-semibold">Your account is at risk</p><p className="mt-1 text-sm">Your {contacts} {contacts.includes(' and ') ? 'are' : 'is'} not verified. Verify your contacts to help protect your account. You can continue using all reseller services without contact verification.</p></div>
  </div>;
}