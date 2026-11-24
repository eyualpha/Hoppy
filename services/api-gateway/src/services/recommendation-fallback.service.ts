import { ResilientHttpClient } from '@hoppy/shared';

import { config } from '../config';
import { logger } from '../config/logger';

export interface HobbyRecommendation {
  hobbyId: string;
  name: string;
  score: number;
  description?: string;
  tags?: string[];
}

export interface RecommendationResponse {
  userId: string;
  recommendations: HobbyRecommendation[];
  cached: boolean;
  fallback: boolean;
}

/**
 * Curated list of popular hobbies served as graceful fallback when Matching Service
 * is unreachable per SRS NFR-REL-003.
 */
export const CURATED_POPULAR_HOBBIES: HobbyRecommendation[] = [
  {
    hobbyId: 'curated-hiking',
    name: 'Hiking & Trekking',
    score: 1.0,
    description: 'Outdoor trail walking and mountain hiking adventures',
    tags: ['outdoors', 'fitness', 'nature'],
  },
  {
    hobbyId: 'curated-photography',
    name: 'Photography',
    score: 0.95,
    description: 'Capturing landscapes, portraits, and street photography',
    tags: ['creative', 'arts', 'visual'],
  },
  {
    hobbyId: 'curated-cooking',
    name: 'Culinary Arts & Cooking',
    score: 0.9,
    description: 'Baking, cooking international cuisines, and culinary skills',
    tags: ['food', 'lifestyle', 'creative'],
  },
  {
    hobbyId: 'curated-board-games',
    name: 'Board Games & Tabletop',
    score: 0.85,
    description: 'Strategy tabletop games, social deduction, and chess',
    tags: ['social', 'strategy', 'indoor'],
  },
  {
    hobbyId: 'curated-bouldering',
    name: 'Bouldering & Rock Climbing',
    score: 0.8,
    description: 'Indoor climbing gyms and outdoor rock bouldering',
    tags: ['fitness', 'adventure', 'sports'],
  },
  {
    hobbyId: 'curated-pottery',
    name: 'Pottery & Ceramics',
    score: 0.75,
    description: 'Handcrafted pottery throwing and sculpting',
    tags: ['crafts', 'creative', 'art'],
  },
  {
    hobbyId: 'curated-yoga',
    name: 'Yoga & Mindfulness',
    score: 0.7,
    description: 'Mindfulness, Vinyasa flows, and mental wellness',
    tags: ['wellness', 'health', 'fitness'],
  },
  {
    hobbyId: 'curated-cycling',
    name: 'Cycling & Road Biking',
    score: 0.65,
    description: 'City cycling, road bike group rides, and bikepacking',
    tags: ['outdoors', 'fitness', 'travel'],
  },
  {
    hobbyId: 'curated-gardening',
    name: 'Urban Gardening',
    score: 0.6,
    description: 'Planting herbs, indoor botanicals, and community gardens',
    tags: ['nature', 'lifestyle', 'sustainability'],
  },
  {
    hobbyId: 'curated-music',
    name: 'Guitar & Music Jamming',
    score: 0.55,
    description: 'Acoustic guitar playing, songwriting, and jam sessions',
    tags: ['music', 'creative', 'social'],
  },
];

export function getCuratedRecommendations(userId: string): RecommendationResponse {
  return {
    userId,
    recommendations: CURATED_POPULAR_HOBBIES,
    cached: false,
    fallback: true,
  };
}

export class GatewayRecommendationService {
  private client: ResilientHttpClient;

  constructor(client?: ResilientHttpClient) {
    this.client = client ?? this.createDefaultClient();
  }

  private createDefaultClient(baseURL?: string): ResilientHttpClient {
    return new ResilientHttpClient(
      {
        serviceName: 'api-gateway',
        operationName: 'recommendations',
        baseURL: baseURL || process.env.MATCHING_SERVICE_URL || config.services.matchingService,
        timeout: 2000,
        volumeThreshold: 3,
      },
      (_err: Error): RecommendationResponse => {
        logger.warn(
          '[Gateway] Matching Service unavailable, serving curated popular hobby fallback',
        );
        return getCuratedRecommendations('anonymous');
      },
    );
  }

  public setBaseURL(url: string): void {
    this.client = this.createDefaultClient(url);
  }

  async getRecommendations(
    userId: string,
    headers: Record<string, string> = {},
  ): Promise<RecommendationResponse> {
    try {
      const response = await this.client.request<RecommendationResponse>({
        method: 'GET',
        url: `/api/recommendations/${encodeURIComponent(userId)}`,
        headers,
      });

      if (response && Array.isArray(response.recommendations)) {
        return {
          ...response,
          userId,
          fallback: response.fallback ?? false,
        };
      }
      return getCuratedRecommendations(userId);
    } catch (error) {
      logger.warn(
        `[Gateway] Failed to retrieve recommendations from Matching Service: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return getCuratedRecommendations(userId);
    }
  }

  getCircuitBreakerState(): string {
    return this.client.getState();
  }
}

export const gatewayRecommendationService = new GatewayRecommendationService();
