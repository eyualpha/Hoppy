'use client';

import * as React from 'react';
import Link from 'next/link';
import { AlertCircle, CheckCircle2, MessageSquare, Star } from 'lucide-react';

import {
  extractErrorMessage,
  ReviewItem,
  reviewsApi,
  ReviewStats,
  ReviewTargetType,
} from '@/lib/api/hoppy';
import { useAuthStore } from '@/store/auth.store';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';

interface ReviewsSectionProps {
  targetId: string;
  targetType: ReviewTargetType;
  targetName?: string;
}

export function ReviewsSection({ targetId, targetType, targetName }: ReviewsSectionProps) {
  const { user, isAuthenticated } = useAuthStore();

  const [reviews, setReviews] = React.useState<ReviewItem[]>([]);
  const [stats, setStats] = React.useState<ReviewStats | null>(null);
  const [loading, setLoading] = React.useState(true);

  const [rating, setRating] = React.useState(5);
  const [hoverRating, setHoverRating] = React.useState<number | null>(null);
  const [title, setTitle] = React.useState('');
  const [comment, setComment] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const loadReviews = React.useCallback(async () => {
    if (!targetId) return;
    try {
      setLoading(true);
      const [listRes, statsRes] = await Promise.all([
        reviewsApi.list({ targetId, targetType, page: 1, limit: 20 }),
        reviewsApi.getStats(targetId, targetType),
      ]);
      setReviews(listRes.items);
      setStats(statsRes);
    } catch {
      // Non-fatal; render empty state
    } finally {
      setLoading(false);
    }
  }, [targetId, targetType]);

  React.useEffect(() => {
    loadReviews();
  }, [loadReviews]);

  const userAlreadyReviewed = React.useMemo(() => {
    if (!user) return false;
    return reviews.some((r) => r.userId === user.id);
  }, [reviews, user]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!comment.trim()) return;
    setSubmitting(true);
    setFeedback(null);

    try {
      const result = await reviewsApi.create({
        targetId,
        targetType,
        rating,
        title: title.trim() || undefined,
        comment: comment.trim(),
      });
      setReviews((prev) => [result.review, ...prev]);
      setStats(result.stats);
      setTitle('');
      setComment('');
      setRating(5);
      setFeedback({
        type: 'success',
        message: 'Review published! Aggregate rating queued via RabbitMQ eventual consistency.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: extractErrorMessage(err, 'Failed to submit review'),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const activeStars = hoverRating ?? rating;
  const totalCount = stats?.totalCount ?? reviews.length;
  const meanRating = stats?.mean ?? 0;

  return (
    <section className="space-y-6">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center space-x-2">
            <MessageSquare className="h-4 w-4 text-green-400" />
            <span>Ratings & Community Reviews</span>
          </h2>
          <p className="text-xs text-zinc-400">
            Verified member feedback {targetName ? `for ${targetName}` : ''} • Synced via Review
            Service
          </p>
        </div>
        <Badge variant="outline" className="w-fit border-zinc-800 text-[10px] font-mono text-zinc-400">
          {targetType} REVIEWS
        </Badge>
      </div>

      {/* Stats Summary + Distribution */}
      <div className="grid grid-cols-1 gap-4 rounded-lg border border-zinc-800 bg-zinc-950 p-5 md:grid-cols-3">
        <div className="flex flex-col justify-center border-b border-zinc-800 pb-4 md:border-b-0 md:border-r md:pb-0 md:pr-5">
          <div className="flex items-baseline space-x-2">
            <span className="font-mono text-4xl font-black text-white">
              {meanRating > 0 ? meanRating.toFixed(1) : '—'}
            </span>
            <span className="text-xs text-zinc-500">/ 5.0</span>
          </div>
          <div className="mt-2 flex items-center space-x-1">
            {[1, 2, 3, 4, 5].map((star) => (
              <Star
                key={star}
                className={`h-4 w-4 ${
                  star <= Math.round(meanRating)
                    ? 'fill-green-500 text-green-500'
                    : 'text-zinc-700'
                }`}
              />
            ))}
          </div>
          <p className="mt-1.5 text-xs text-zinc-400">
            Based on <span className="font-mono font-semibold text-white">{totalCount}</span>{' '}
            {totalCount === 1 ? 'review' : 'reviews'}
          </p>
        </div>

        <div className="space-y-1.5 md:col-span-2 md:pl-2">
          {[5, 4, 3, 2, 1].map((star) => {
            const count = stats?.distribution?.[star as 1 | 2 | 3 | 4 | 5] ?? 0;
            const pct = totalCount > 0 ? (count / totalCount) * 100 : 0;
            return (
              <div key={star} className="flex items-center space-x-3 text-xs">
                <span className="w-10 font-mono text-zinc-400">{star} ★</span>
                <div className="flex-1">
                  <Progress value={pct} indicatorColor="bg-green-500" className="h-2 bg-zinc-900" />
                </div>
                <span className="w-8 text-right font-mono text-[11px] text-zinc-400">{count}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Write a Review Form */}
      <Card className="border-zinc-800 bg-zinc-950">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-bold text-white">Leave a Rating & Review</CardTitle>
          <CardDescription className="text-xs">
            One review allowed per member per {targetType.toLowerCase()}. Ratings immediately update
            community scores.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!isAuthenticated ? (
            <div className="flex flex-col items-start justify-between gap-3 rounded-md border border-zinc-800 bg-zinc-900/60 p-4 sm:flex-row sm:items-center">
              <p className="text-xs text-zinc-300">
                Sign in to share your rating and experience with the community.
              </p>
              <Link href="/login">
                <Button size="sm" className="bg-green-600 text-xs text-white hover:bg-green-700">
                  Log In to Review
                </Button>
              </Link>
            </div>
          ) : userAlreadyReviewed ? (
            <div className="flex items-center space-x-2 rounded-md border border-green-800/70 bg-green-950/30 p-3 text-xs text-green-400">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>You have already submitted a review for this {targetType.toLowerCase()}.</span>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {feedback && (
                <div
                  className={`flex items-center space-x-2 rounded border px-3 py-2 text-xs ${
                    feedback.type === 'success'
                      ? 'border-green-700 bg-green-950/40 text-green-300'
                      : 'border-red-800 bg-red-950/40 text-red-300'
                  }`}
                >
                  {feedback.type === 'success' ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-green-400" />
                  ) : (
                    <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
                  )}
                  <span>{feedback.message}</span>
                </div>
              )}

              {/* Star Selector */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-300">Your Rating</label>
                <div className="flex items-center space-x-1.5">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onMouseEnter={() => setHoverRating(star)}
                      onMouseLeave={() => setHoverRating(null)}
                      onClick={() => setRating(star)}
                      className="rounded p-1 transition-colors hover:bg-zinc-900"
                      aria-label={`Rate ${star} out of 5 stars`}
                    >
                      <Star
                        className={`h-6 w-6 ${
                          star <= activeStars
                            ? 'fill-green-500 text-green-500'
                            : 'text-zinc-700'
                        }`}
                      />
                    </button>
                  ))}
                  <span className="ml-2 font-mono text-xs text-green-400">{activeStars} / 5</span>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-300">
                  Headline <span className="text-zinc-500">(optional)</span>
                </label>
                <Input
                  placeholder="Summarize your experience..."
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={120}
                  className="text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-300">Review Comment</label>
                <textarea
                  placeholder="What stood out? Share tips or highlights for future attendees..."
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  required
                  rows={3}
                  maxLength={2000}
                  className="w-full rounded-md border border-zinc-800 bg-zinc-900 p-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-green-500"
                />
              </div>

              <Button
                type="submit"
                disabled={submitting || !comment.trim()}
                size="sm"
                className="bg-green-600 px-4 text-xs font-semibold text-white hover:bg-green-700"
              >
                {submitting ? 'Publishing Review...' : 'Submit Review'}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>

      {/* Review List */}
      <div className="space-y-3">
        {loading ? (
          <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-6 text-center text-xs text-zinc-500">
            Loading community reviews...
          </div>
        ) : reviews.length === 0 ? (
          <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-6 text-center text-xs text-zinc-400">
            No reviews yet. Be the first member to rate this {targetType.toLowerCase()}!
          </div>
        ) : (
          reviews.map((rev) => (
            <Card key={rev._id} className="border-zinc-800 bg-zinc-950">
              <CardContent className="p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <div className="flex items-center space-x-0.5">
                      {[1, 2, 3, 4, 5].map((s) => (
                        <Star
                          key={s}
                          className={`h-3.5 w-3.5 ${
                            s <= rev.rating ? 'fill-green-500 text-green-500' : 'text-zinc-700'
                          }`}
                        />
                      ))}
                    </div>
                    {rev.title && <span className="text-xs font-bold text-white">{rev.title}</span>}
                  </div>
                  <span className="font-mono text-[10px] text-zinc-500">
                    {new Date(rev.createdAt).toLocaleDateString()}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-zinc-300">{rev.comment}</p>
                <div className="text-[10px] font-mono text-zinc-500">
                  Member ID: {rev.userId.slice(0, 8)}...
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </section>
  );
}
