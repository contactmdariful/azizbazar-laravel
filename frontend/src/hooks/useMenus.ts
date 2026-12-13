import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

interface MenuItem {
  id: string;
  menu_id: string;
  title_en: string;
  url: string;
  parent_id: string | null;
  sort_order: number;
  is_active: boolean;
}

interface Menu {
  id: string;
  name: string;
  location: string;
  is_active: boolean;
}

export const useMenuByLocation = (location: string) => {
  return useQuery({
    queryKey: ['menu', location],
    queryFn: async () => {
      // First get the menu for this location
      const { data: menu, error: menuError } = await supabase
        .from('menus')
        .select('*')
        .eq('location', location)
        .eq('is_active', true)
        .maybeSingle();

      if (menuError) throw menuError;
      if (!menu) return null;

      // Then get all menu items for this menu
      const { data: items, error: itemsError } = await supabase
        .from('menu_items')
        .select('*')
        .eq('menu_id', menu.id)
        .eq('is_active', true)
        .order('sort_order', { ascending: true });

      if (itemsError) throw itemsError;

      return {
        menu: menu as Menu,
        items: items as MenuItem[],
      };
    },
  });
};

export const useHeaderMenu = () => useMenuByLocation('header');
export const useFooterMenu = () => useMenuByLocation('footer');
export const useMobileMenu = () => useMenuByLocation('mobile');
