import { Link } from 'react-router-dom';
import { Facebook, Instagram, Youtube, Phone, Mail, MapPin, MessageCircle, ArrowUp, Music2, Smartphone } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useSiteInfo } from '@/hooks/useSettings';
import { useFooterSettings, useFooterLinks } from '@/hooks/useFooterSettings';
import { useMemo } from 'react';
import { Button } from '@/components/ui/button';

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
