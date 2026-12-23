import { app, _app } from './app';
import { db } from './db';
import { logger } from './logger';
import { runMigrations } from './migrate';
import { wsManager } from './websocket';
import { HabitReminderService } from './services/habit-reminder-service';
import { HamBotIntegration } from './integrations/hambot';

const isProduction = process.env.NODE_ENV === 'production';

if (isProduction && !process.env.CALENDAR_SECRET) {
  logger.error(
    'CALENDAR_SECRET is not set: anyone who knows a user ID can work out that calendar feed address'
  );
}

if (isProduction) {
  try {
    logger.info('🔄 Running database migrations...');
    await runMigrations();
    logger.info('✅ Migrations completed successfully');
  } catch (error) {
    logger.error(error, '❌ Migration failed');
    process.exit(1);
  }
}

app
  .onStart(async () => {
    try {
      // Initialize WebSocket manager
      wsManager.setApp(_app);
    } catch (error) {
      logger.error(error, 'Websocket Startup Failed');
    }

    // Check for missing habit reminders on startup
    try {
      logger.info('🔔 Checking for missing habit reminders...');
      const reminderService = new HabitReminderService(db);
      const created = await reminderService.createDailyReminders();
      logger.info(`✅ Created ${created} habit reminders`);
    } catch (error) {
      logger.error(error, 'Failed to check habit reminders on startup');
    }

    logger.info(`🚀 HamFlow server running at http://localhost:${app.server?.port}`);

    // Send debug webhook on startup (production only)
    if (isProduction) {
      try {
        const hambot = new HamBotIntegration(db);
        if (hambot.isConfigured()) {
          const startupMessage =
            `🚀 **HamFlow Server Started**\n\n` +
            `⏰ Time: ${new Date().toLocaleString('en-US', { timeZone: 'Asia/Tokyo' })} JST\n` +
            `🌐 Port: ${app.server?.port}\n` +
            `💻 Environment: ${process.env.NODE_ENV || 'production'}`;

          const success = await hambot.send(startupMessage, 'debug');
          if (success) {
            logger.info('📨 Sent startup webhook to debug channel');
          } else {
            logger.warn('Failed to send startup webhook');
          }
        }
      } catch (error) {
        logger.error(error, 'Failed to send startup webhook');
      }
    }
  })
  .listen(3000);

const shutdown = (exitCode: number) => {
  logger.info('Shutting down server...');
  app.server?.stop(true);
  process.exit(exitCode);
};

process.on('SIGTERM', () => shutdown(0));
process.on('SIGINT', () => shutdown(0));
process.on('SIGUSR2', () => shutdown(0)); // For nodemon restarts

process.on('uncaughtException', (error) => {
  logger.error(error, 'Uncaught Exception');
  shutdown(1);
});

process.on('unhandledRejection', (reason) => {
  logger.error(reason, 'Unhandled Rejection');
  shutdown(1);
});
