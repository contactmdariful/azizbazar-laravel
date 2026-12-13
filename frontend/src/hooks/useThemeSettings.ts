import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Json } from '@/integrations/supabase/types';

export interface ThemeConfig {
  primary: string;
  secondary: string;
  accent: string;
  background: string;
  foreground: string;
  muted: string;
  card: string;
  border: string;
  darkMode: boolean;
  fontFamily: string;
  headingFont: string;
}

const defaultTheme: ThemeConfig = {
  primary: '218 78% 46%',
  secondary: '240 4.8% 95.9%',
  accent: '28 95% 53%',
  background: '0 0% 100%',
  foreground: '222.2 84% 4.9%',
  muted: '210 40% 96.1%',
  card: '0 0% 100%',
  border: '214.3 31.8% 91.4%',
  darkMode: false,
  fontFamily: 'Hind Siliguri',
  headingFont: 'Hind Siliguri',
};

export const useThemeSettings = () => {
  return useQuery({
    queryKey: ['theme-settings'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('site_settings')
        .select('*')
        .eq('key', 'theme_config')
        .maybeSingle();

      if (error) throw error;
      
      if (!data) return defaultTheme;
      
      return { ...defaultTheme, ...data.value as unknown as Partial<ThemeConfig> };
    },
  });
};

export const useUpdateTheme = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (theme: ThemeConfig) => {
      const { data: existing } = await supabase
        .from('site_settings')
        .select('id')
        .eq('key', 'theme_config')
        .maybeSingle();

      if (existing) {
        const { error } = await supabase
          .from('site_settings')
          .update({ value: theme as unknown as Json })
          .eq('key', 'theme_config');
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('site_settings')
          .insert({ key: 'theme_config', value: theme as unknown as Json });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['theme-settings'] });
    },
  });
};

export const fontOptions = [
  { name: 'Hind Siliguri', value: 'Hind Siliguri', url: 'https://fonts.googleapis.com/css2?family=Hind+Siliguri:wght@300;400;500;600;700&display=swap', category: 'Bangla' },
  { name: 'Noto Sans Bengali', value: 'Noto Sans Bengali', url: 'https://fonts.googleapis.com/css2?family=Noto+Sans+Bengali:wght@300;400;500;600;700&display=swap', category: 'Bangla' },
  { name: 'Tiro Bangla', value: 'Tiro Bangla', url: 'https://fonts.googleapis.com/css2?family=Tiro+Bangla:ital@0;1&display=swap', category: 'Bangla' },
  { name: 'Galada', value: 'Galada', url: 'https://fonts.googleapis.com/css2?family=Galada&display=swap', category: 'Bangla' },
  { name: 'Inter', value: 'Inter', url: 'https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap', category: 'Sans Serif' },
  { name: 'Poppins', value: 'Poppins', url: 'https://fonts.googleapis.com/css2?family=Poppins:wght@300;400;500;600;700&display=swap', category: 'Sans Serif' },
  { name: 'Open Sans', value: 'Open Sans', url: 'https://fonts.googleapis.com/css2?family=Open+Sans:wght@300;400;500;600;700&display=swap', category: 'Sans Serif' },
  { name: 'Roboto', value: 'Roboto', url: 'https://fonts.googleapis.com/css2?family=Roboto:wght@300;400;500;700&display=swap', category: 'Sans Serif' },
  { name: 'Lato', value: 'Lato', url: 'https://fonts.googleapis.com/css2?family=Lato:wght@300;400;700&display=swap', category: 'Sans Serif' },
  { name: 'Nunito', value: 'Nunito', url: 'https://fonts.googleapis.com/css2?family=Nunito:wght@300;400;500;600;700&display=swap', category: 'Sans Serif' },
  { name: 'Playfair Display', value: 'Playfair Display', url: 'https://fonts.googleapis.com/css2?family=Playfair+Display:wght@400;500;600;700&display=swap', category: 'Serif' },
  { name: 'Merriweather', value: 'Merriweather', url: 'https://fonts.googleapis.com/css2?family=Merriweather:wght@300;400;700&display=swap', category: 'Serif' },
  { name: 'Lora', value: 'Lora', url: 'https://fonts.googleapis.com/css2?family=Lora:wght@400;500;600;700&display=swap', category: 'Serif' },
];

const loadFont = (fontValue: string) => {
  const font = fontOptions.find(f => f.value === fontValue);
  if (!font) return;
  
  const existingLink = document.querySelector(`link[data-font="${fontValue}"]`);
  if (existingLink) return;
  
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = font.url;
  link.setAttribute('data-font', fontValue);
  document.head.appendChild(link);
};

export const applyTheme = (theme: ThemeConfig) => {
  const root = document.documentElement;
  
  root.style.setProperty('--primary', theme.primary);
  root.style.setProperty('--secondary', theme.secondary);
  root.style.setProperty('--accent', theme.accent);
  root.style.setProperty('--background', theme.background);
  root.style.setProperty('--foreground', theme.foreground);
  root.style.setProperty('--muted', theme.muted);
  root.style.setProperty('--card', theme.card);
  root.style.setProperty('--border', theme.border);
  
  // Load and apply fonts
  if (theme.fontFamily) {
    loadFont(theme.fontFamily);
    root.style.setProperty('--font-body', `'${theme.fontFamily}', system-ui, sans-serif`);
  }
  
  if (theme.headingFont) {
    loadFont(theme.headingFont);
    root.style.setProperty('--font-heading', `'${theme.headingFont}', system-ui, sans-serif`);
  }
  
  if (theme.darkMode) {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
};
