import AdminLayout from '@/components/admin/AdminLayout';
import AdminPageHeader from '@/components/admin/AdminPageHeader';
import { LandingPageList } from '@/components/landing-pages/LandingPageList';

const AdminLandingPages = () => (
  <AdminLayout>
    <AdminPageHeader title="Landing Pages" description="যেকোনো প্রোডাক্টের জন্য একটি কাস্টম ল্যান্ডিং পেজ তৈরি করুন — হিরো, কাউন্টডাউন, প্রাইসিং, টেস্টিমোনিয়াল ও সরাসরি অর্ডার ফর্মসহ।" />
    <div className="mt-4"><LandingPageList isAdmin /></div>
  </AdminLayout>
);

export default AdminLandingPages;
