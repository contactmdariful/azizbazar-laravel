import { supabase } from '@/integrations/supabase/client';

interface CronSetupResult {
  success: boolean;
  cronExpression: string;
  utcTime: string;
  bstTime: string;
  setupSql: string;
}

/**
 * Generates the SQL needed to set up a cron job for low stock notifications
 */
export const generateCronSetupSql = (hour: number, minute: number): CronSetupResult => {
  // Convert Bangladesh time (UTC+6) to UTC for cron
  let utcHour = hour - 6;
  if (utcHour < 0) utcHour += 24;
  
  const cronExpression = `${minute} ${utcHour} * * *`;
  // The Laravel scheduler runs "stock:alert" daily at the configured time; the server needs only one cron entry.
  const setupSql = `# Low-stock alerts run from the Laravel scheduler (daily ${hour.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')} BST = ${utcHour.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')} UTC).
# The only cron entry the server needs (already installed by the deploy workflow):
* * * * * cd ~/azizbazar/backend && php artisan schedule:run >> /dev/null 2>&1`;

  return {
    success: true,
    cronExpression,
    utcTime: `${utcHour.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')} UTC`,
    bstTime: `${hour.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')} BST`,
    setupSql,
  };
};

/**
 * Hook to help with cron job setup for low stock notifications
 */
export const useCronSetup = () => {
  const setupCronJob = async (hour: number, minute: number) => {
    try {
      const { data, error } = await supabase.functions.invoke('low-stock-notification', {
        body: { action: 'setup-cron', hour, minute },
      });
      
      if (error) throw error;
      
      // Generate the SQL for manual setup
      const cronInfo = generateCronSetupSql(hour, minute);
      
      return {
        success: true,
        ...data,
        setupSql: cronInfo.setupSql,
      };
    } catch (error) {
      console.error('Error setting up cron:', error);
      
      // Still return the SQL for manual setup
      const cronInfo = generateCronSetupSql(hour, minute);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
        setupSql: cronInfo.setupSql,
      };
    }
  };

  return { setupCronJob, generateCronSetupSql };
};
