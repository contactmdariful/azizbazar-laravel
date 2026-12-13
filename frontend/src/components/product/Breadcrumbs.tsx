import { Link } from 'react-router-dom';
import { ChevronRight, Home } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { Category } from '@/types/database';

interface BreadcrumbsProps {
  productName: string;
  categories?: Category[];
}

const Breadcrumbs = ({ productName, categories }: BreadcrumbsProps) => {
  const { t } = useLanguage();
  
  // Get the first category for breadcrumb (prioritize gender, then product_type)
  const primaryCategory = categories?.find(c => c.type === 'gender') 
    || categories?.find(c => c.type === 'product_type')
    || categories?.[0];
  
  return (
    <nav className="flex items-center gap-1 text-sm text-muted-foreground overflow-x-auto pb-2 scrollbar-none">
      <Link 
        to="/" 
        className="flex items-center gap-1 hover:text-foreground transition-colors shrink-0"
      >
        <Home className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">{t('nav.home')}</span>
      </Link>
      
      <ChevronRight className="h-3.5 w-3.5 shrink-0" />
      
      <Link 
        to="/shop" 
        className="hover:text-foreground transition-colors shrink-0"
      >
        {t('nav.shop')}
      </Link>
      
      {primaryCategory && (
        <>
          <ChevronRight className="h-3.5 w-3.5 shrink-0" />
          <Link 
            to={`/shop?category=${primaryCategory.slug}`}
            className="hover:text-foreground transition-colors shrink-0"
          >
            {primaryCategory.name_en}
          </Link>
        </>
      )}
      
      <ChevronRight className="h-3.5 w-3.5 shrink-0" />
      <span className="text-foreground font-medium truncate max-w-[200px] sm:max-w-none">
        {productName}
      </span>
    </nav>
  );
};

export default Breadcrumbs;
