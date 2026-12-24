export interface WSMessage {
  type: string;
  data?: unknown;
}

interface WSApp {
  server?: {
    publish: (channel: string, data: string) => void;
  } | null;
}

class WebSocketManager {
  private static instance: WebSocketManager;
  private app: WSApp | null = null;

  private constructor() {}

  static getInstance(): WebSocketManager {
    if (!WebSocketManager.instance) {
      WebSocketManager.instance = new WebSocketManager();
    }
    return WebSocketManager.instance;
  }

  setApp(app: WSApp) {
    this.app = app;
  }

  // Broadcast to specific user
  broadcastToUser(userId: string, message: WSMessage) {
    if (this.app?.server?.publish) {
      const channel = `user:${userId}`;
      const payload = JSON.stringify(message);
      this.app.server.publish(channel, payload);
    }
  }

  // Broadcast inbox updates
  broadcastInboxUpdate(userId: string, space: string) {
    this.broadcastToUser(userId, {
      type: 'inbox-update',
      data: {
        userId,
        space
      }
    });
  }

  // Send reminder notification
  sendReminder(userId: string, message: string, link?: string | null) {
    this.broadcastToUser(userId, {
      type: 'reminder',
      data: {
        userId,
        message,
        link: link || undefined,
        timestamp: new Date().toISOString()
      }
    });
  }
}

export const wsManager = WebSocketManager.getInstance();
