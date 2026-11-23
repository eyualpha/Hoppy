export interface ActiveRsvpAttendee {
  userId: string;
  status: 'GOING' | 'MAYBE';
}

export interface IEventApiClient {
  getActiveRsvps(eventId: string): Promise<ActiveRsvpAttendee[]>;
}

export class EventApiClient implements IEventApiClient {
  private baseUrl: string;
  private timeoutMs: number;

  constructor(baseUrl?: string, timeoutMs = 5000) {
    this.baseUrl = baseUrl || process.env.EVENT_SERVICE_URL || 'http://localhost:4003';
    this.timeoutMs = timeoutMs;
  }

  async getActiveRsvps(eventId: string): Promise<ActiveRsvpAttendee[]> {
    if (process.env.NODE_ENV === 'test' && !process.env.EVENT_SERVICE_URL) {
      // In isolated unit tests without an active HTTP server, return empty to avoid socket errors
      return [];
    }

    const url = `${this.baseUrl}/api/events/${encodeURIComponent(eventId)}/rsvps`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await fetch(url, {
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
        },
      });

      if (!response.ok) {
        if (response.status === 404) {
          return [];
        }
        throw new Error(
          `Event Service returned HTTP ${response.status} when querying RSVPs for event ${eventId}`,
        );
      }

      const body = (await response.json()) as {
        success?: boolean;
        data?: {
          rsvps?: Array<{ userId: string; status: string }>;
        };
      };

      const rsvps = body?.data?.rsvps || [];
      return rsvps
        .filter((r) => r.status === 'GOING' || r.status === 'MAYBE')
        .map((r) => ({
          userId: r.userId,
          status: r.status as 'GOING' | 'MAYBE',
        }));
    } finally {
      clearTimeout(timer);
    }
  }
}
