import { Link } from 'react-router-dom';
import { Facebook, Instagram, Youtube, Phone, Mail, MapPin, MessageCircle, ArrowUp, Music2, Smartphone } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useSiteInfo } from '@/hooks/useSettings';
import { useFooterSettings, useFooterLinks } from '@/hooks/useFooterSettings';
import { useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { openCookieSettings } from '@/lib/adConsent';

const Footer = () => {
  const { t } = useLanguage();
  const { data: siteInfo } = useSiteInfo();
  const { data: footerSettings } = useFooterSettings();
  const { data: footerLinks } = useFooterLinks();

  const siteName = siteInfo?.name_en || 'Aziz Bazar';
  const footerLogoUrl = (siteInfo as any)?.footer_logo_url || (siteInfo as any)?.header_logo_url || (siteInfo as any)?.logo_url;
  const footerLogoHeight = (siteInfo as any)?.footer_logo_height || 32;
  const aboutText = footerSettings?.about_text_en || "Your trusted online shopping destination.";
  const copyrightText = footerSettings?.copyright_text_en;

  const paymentMethods = useMemo(() => {
    const raw = footerSettings?.payment_methods || 'bKash,Nagad,COD';
    return raw.split(',').map((m: string) => m.trim()).filter(Boolean);
  }, [footerSettings?.payment_methods]);

  const groupedLinks = useMemo(() => {
    if (!footerLinks || footerLinks.length === 0) return {};
    return footerLinks.reduce((acc, link) => {
      if (!acc[link.group_name_en]) acc[link.group_name_en] = [];
      acc[link.group_name_en].push(link);
      return acc;
    }, {} as Record<string, typeof footerLinks>);
  }, [footerLinks]);

  const linkGroups = Object.entries(groupedLinks);
  const hasSocialLinks = footerSettings?.facebook_url || footerSettings?.instagram_url || footerSettings?.youtube_url || footerSettings?.tiktok_url || footerSettings?.whatsapp_number;

  const scrollToTop = () => window.scrollTo({ top: 0, behavior: 'smooth' });

  const whatsappLink = footerSettings?.whatsapp_number
    ? `https://wa.me/${footerSettings.whatsapp_number}${footerSettings.whatsapp_message ? `?text=${encodeURIComponent(footerSettings.whatsapp_message)}` : ''}`
    : null;

  return (
    <footer className="border-t border-border pb-20 md:pb-0">
      <div className="bg-background text-foreground px-4 py-2 flex justify-center gap-4">
        <Button variant="link" onClick={openCookieSettings}>Cookie settings</Button>
        <Button variant="link" asChild><Link to="/page/privacy-policy">Privacy policy</Link></Button>
      </div>
      {/* Main footer */}
      <div className="bg-[#0c1645] text-white/80">
        <div className="container mx-auto px-4 py-10 sm:py-14">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 lg:gap-10">
            {/* Brand column */}
            <div className="space-y-4">
              {footerLogoUrl ? (
                <Link to="/" className="inline-block">
                  <img src={footerLogoUrl} alt={siteName} style={{ height: `${footerLogoHeight}px` }} className="w-auto object-contain brightness-0 invert" />
                </Link>
              ) : (
                <Link to="/" className="inline-block">
                  <span className="text-xl font-bold tracking-tight text-white">{siteName}</span>
                </Link>
              )}
              <p className="text-sm leading-relaxed opacity-70 max-w-xs">{aboutText}</p>

              {hasSocialLinks && (
                <div className="flex items-center gap-2 pt-1">
                  <SocialIcon href={footerSettings?.facebook_url} label="Facebook"><Facebook className="h-4 w-4" /></SocialIcon>
                  <SocialIcon href={footerSettings?.instagram_url} label="Instagram"><Instagram className="h-4 w-4" /></SocialIcon>
                  <SocialIcon href={footerSettings?.youtube_url} label="YouTube"><Youtube className="h-4 w-4" /></SocialIcon>
                  <SocialIcon href={footerSettings?.tiktok_url} label="TikTok"><Music2 className="h-4 w-4" /></SocialIcon>
                  <SocialIcon href={whatsappLink} label="WhatsApp"><MessageCircle className="h-4 w-4" /></SocialIcon>
                </div>
              )}

            </div>

            {/* Dynamic link groups */}
            {linkGroups.map(([groupName, links]) => (
              <div key={groupName} className="space-y-3">
                <h4 className="text-sm font-bold uppercase tracking-widest text-white/50">{groupName}</h4>
                <ul className="space-y-2">
                  {links.map((link) => (
                    <li key={link.id}>
                      {link.url.startsWith('/') ? (
                        <Link to={link.url} className="text-sm hover:text-white transition-colors inline-block">{link.title_en}</Link>
                      ) : (
                        <a href={link.url} target="_blank" rel="noopener noreferrer" className="text-sm hover:text-white transition-colors inline-block">{link.title_en}</a>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}

            {/* Contact column */}
            <div className="space-y-3">
              <h4 className="text-sm font-bold uppercase tracking-widest text-white/50">{t('footer.contact')}</h4>
              <ul className="space-y-3">
                {(footerSettings?.contact_phone || siteInfo?.phone) && (
                  <li>
                    <a href={`tel:${footerSettings?.contact_phone || siteInfo?.phone}`}
                      className="flex items-center gap-2.5 text-sm hover:text-white transition-all">
                      <Phone className="h-4 w-4 shrink-0 opacity-50" />
                      <span>{footerSettings?.contact_phone || siteInfo?.phone}</span>
                    </a>
                  </li>
                )}
                {(footerSettings?.contact_email || siteInfo?.email) && (
                  <li>
                    <a href={`mailto:${footerSettings?.contact_email || siteInfo?.email}`}
                      className="flex items-center gap-2.5 text-sm hover:text-white transition-all min-w-0">
                      <Mail className="h-4 w-4 shrink-0 opacity-50" />
                      <span className="break-all min-w-0">{footerSettings?.contact_email || siteInfo?.email}</span>
                    </a>
                  </li>
                )}
                {(footerSettings?.contact_address || siteInfo?.address) && (
                  <li className="flex items-start gap-2.5 text-sm">
                    <MapPin className="h-4 w-4 shrink-0 mt-0.5 opacity-50" />
                    <span className="leading-relaxed">{footerSettings?.contact_address || siteInfo?.address}</span>
                  </li>
                )}
              </ul>

              {/* Download App */}
              <div className="pt-4 space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-widest text-white/50">Download Our App</h4>
                <div className="flex gap-2">
                  <Link to="/install" className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white/10 border border-white/15 hover:bg-white/20 transition-colors">
                    <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor"><path d="M3.609 1.814L13.792 12 3.61 22.186a.996.996 0 0 1-.61-.92V2.734a1 1 0 0 1 .609-.92zm10.89 10.893l2.302 2.302-10.937 6.333 8.635-8.635zm3.199-1.38l2.545 1.474c.308.178.5.508.5.866s-.192.688-.5.866l-2.545 1.474-2.545-2.707 2.545-1.973zM5.864 3.469L16.8 9.802l-2.302 2.302-8.634-8.635z"/></svg>
                    <div className="text-left">
                      <p className="text-[9px] leading-none opacity-60">GET IT ON</p>
                      <p className="text-xs font-semibold leading-tight">Google Play</p>
                    </div>
                  </Link>
                  <Link to="/install" className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white/10 border border-white/15 hover:bg-white/20 transition-colors">
                    <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor"><path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.8-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M13 3.5c.73-.83 1.94-1.46 2.94-1.5.13 1.17-.34 2.35-1.04 3.19-.69.85-1.83 1.51-2.95 1.42-.15-1.15.41-2.35 1.05-3.11z"/></svg>
                    <div className="text-left">
                      <p className="text-[9px] leading-none opacity-60">Download on the</p>
                      <p className="text-xs font-semibold leading-tight">App Store</p>
                    </div>
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom bar */}
      <div className="bg-[#091236] relative">
        <div className="container mx-auto px-4 py-4">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
            <p className="text-sm text-white/50">
              {copyrightText || `© ${new Date().getFullYear()} ${siteName}. ${t('footer.rights')}.`}
            </p>
            <div className="flex items-center gap-1.5 flex-wrap">
              {paymentMethods.map((m: string) => (
                <span key={m} className="px-3 py-1 rounded-full border border-white/15 bg-white/5 text-xs font-medium text-white/60 hover:bg-white/10 transition-colors">{m}</span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
};

// Small helper component for social icons
const SocialIcon = ({ href, label, children }: { href: string | null | undefined; label: string; children: React.ReactNode }) => {
  if (!href) return null;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer"
      className="h-9 w-9 rounded-full border border-white/20 flex items-center justify-center hover:bg-white/10 hover:border-white/40 transition-all"
      aria-label={label}>
      {children}
    </a>
  );
};

export default Footer;
