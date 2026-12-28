import AdminLayout from '@/components/admin/AdminLayout';
import AdminPageHeader from '@/components/admin/AdminPageHeader';
import { LandingPageList } from '@/components/landing-pages/LandingPageList';

const AdminLandingPages = () => (
  <AdminLayout>
    <AdminPageHeader title="Landing Pages" description="Build a custom landing page for any product — with hero, countdown, pricing, testimonials and a direct order form." />
    <div className="mt-4"><LandingPageList isAdmin /></div>
  </AdminLayout>
);

export default AdminLandingPages;
