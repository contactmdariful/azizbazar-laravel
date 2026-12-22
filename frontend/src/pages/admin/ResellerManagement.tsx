import AdminLayout from '@/components/admin/AdminLayout';
import AdminPageHeader from '@/components/admin/AdminPageHeader';
import AdminWithdrawals from '@/components/admin/AdminWithdrawals';
import ResellerNotices from '@/components/admin/ResellerNotices';
import ResellerSettingsForm from '@/components/admin/ResellerSettingsForm';
import ResellerTutorialManager from '@/components/admin/ResellerTutorialManager';
import AdminSubscriptionPlans from '@/components/admin/AdminSubscriptionPlans';

export default function ResellerManagement({ section }: { section: 'settings' | 'withdrawals' | 'notices' | 'tutorials' | 'subscriptions' }) {
  const title = section === 'tutorials' ? 'Reseller Tutorials' : section === 'settings' ? 'Reseller Settings' : section === 'withdrawals' ? 'Withdrawal Requests' : section === 'subscriptions' ? 'Subscription Plans' : 'Reseller Notice Board';
  return <AdminLayout><AdminPageHeader title={title} />{section === 'tutorials' ? <ResellerTutorialManager /> : section === 'settings' ? <ResellerSettingsForm /> : section === 'withdrawals' ? <AdminWithdrawals /> : section === 'subscriptions' ? <AdminSubscriptionPlans /> : <ResellerNotices />}</AdminLayout>;
}