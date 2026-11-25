import Link from 'next/link';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Compass,
  Cpu,
  Flame,
  Layers,
  MapPin,
  Sparkles,
  Users,
} from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';

export default function HomePage() {
  return (
    <div className="flex flex-col space-y-16 pb-16">
      {/* ── HERO SECTION ── */}
      <section className="relative border-b border-zinc-800 bg-zinc-950 px-4 py-20 sm:px-6 lg:py-28">
        <div className="container mx-auto max-w-5xl text-center">
          <Badge
            variant="default"
            className="mb-4 inline-flex items-center space-x-1.5 px-3 py-1 text-xs"
          >
            <Sparkles className="h-3.5 w-3.5 text-green-400" />
            <span>Python TF-IDF Vector Recommendations Active</span>
          </Badge>

          <h1 className="text-4xl font-extrabold tracking-tight text-white sm:text-6xl md:text-7xl">
            Find your next obsession.
            <br />
            <span className="text-green-500">Connect in real life.</span>
          </h1>

          <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-zinc-400 sm:text-lg">
            Hoppy matches you with nearby community events and passionate hobbyists. Built with
            strict ACID RSVP capacity guarantees, polyglot persistence, and machine-learning
            affinity scoring.
          </p>

          <div className="mt-8 flex flex-col items-center justify-center space-y-3 sm:flex-row sm:space-x-4 sm:space-y-0">
            <Link href="/events">
              <Button
                size="lg"
                className="h-12 space-x-2 bg-green-600 px-6 text-sm font-semibold text-white hover:bg-green-700"
              >
                <Compass className="h-4 w-4" />
                <span>Explore Events Near You</span>
              </Button>
            </Link>
            <Link href="/hobbies">
              <Button
                variant="outline"
                size="lg"
                className="h-12 space-x-2 border-zinc-800 bg-zinc-900 px-6 text-sm font-semibold text-zinc-200 hover:text-white"
              >
                <Layers className="h-4 w-4" />
                <span>Browse Hobby Directory</span>
              </Button>
            </Link>
          </div>

          {/* Quick Metrics Bar */}
          <div className="mx-auto mt-14 grid max-w-3xl grid-cols-2 gap-4 border-t border-zinc-900 pt-8 sm:grid-cols-4">
            <div className="text-left">
              <p className="font-mono text-2xl font-bold text-white">9.4ms</p>
              <p className="text-xs text-zinc-500">Gateway p95 Read Latency</p>
            </div>
            <div className="text-left">
              <p className="font-mono text-2xl font-bold text-green-400">100k</p>
              <p className="text-xs text-zinc-500">Geospatial Index Scale</p>
            </div>
            <div className="text-left">
              <p className="font-mono text-2xl font-bold text-white">0%</p>
              <p className="text-xs text-zinc-500">RSVP Overbooking Rate</p>
            </div>
            <div className="text-left">
              <p className="font-mono text-2xl font-bold text-green-400">7</p>
              <p className="text-xs text-zinc-500">Polyglot Microservices</p>
            </div>
          </div>
        </div>
      </section>

      {/* ── RECOMMENDED FOR YOU (Python Matching Engine Showcase) ── */}
      <section className="container mx-auto max-w-7xl px-4 sm:px-6">
        <div className="flex items-center justify-between pb-6">
          <div>
            <div className="flex items-center space-x-2">
              <h2 className="text-2xl font-bold tracking-tight text-white">Recommended For You</h2>
              <Badge variant="outline" className="border-green-800 text-green-400 text-[10px]">
                TF-IDF Cosine Similarity
              </Badge>
            </div>
            <p className="text-xs text-zinc-400 mt-1">
              Personalized hobby affinities computed via scikit-learn and cached in Redis
            </p>
          </div>
          <Link
            href="/onboarding"
            className="flex items-center space-x-1 text-xs font-semibold text-green-400 hover:text-green-300"
          >
            <span>Customize Interests</span>
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {/* Card 1 */}
          <Card className="hover:border-zinc-700">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <Badge variant="secondary" className="text-[11px]">
                  Outdoors & Sports
                </Badge>
                <Badge
                  variant="default"
                  className="bg-green-950 text-green-400 border-green-800 text-[11px]"
                >
                  96% Match
                </Badge>
              </div>
              <CardTitle className="mt-2 text-lg">Bouldering & Rock Climbing</CardTitle>
              <CardDescription>
                Indoor climbing gyms, outdoor boulder crags, and grip strength training.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex items-center justify-between border-t border-zinc-800/80 pt-3 text-xs text-zinc-400">
                <span>8 Active Local Events</span>
                <Link href="/events?hobby=bouldering" className="text-green-400 hover:underline">
                  View Events →
                </Link>
              </div>
            </CardContent>
          </Card>

          {/* Card 2 */}
          <Card className="hover:border-zinc-700">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <Badge variant="secondary" className="text-[11px]">
                  Creative & Visual
                </Badge>
                <Badge
                  variant="default"
                  className="bg-green-950 text-green-400 border-green-800 text-[11px]"
                >
                  89% Match
                </Badge>
              </div>
              <CardTitle className="mt-2 text-lg">Landscape Photography</CardTitle>
              <CardDescription>
                Golden hour photowalks, DSLR composition, and manual exposure masterclasses.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex items-center justify-between border-t border-zinc-800/80 pt-3 text-xs text-zinc-400">
                <span>5 Active Local Events</span>
                <Link href="/events?hobby=photography" className="text-green-400 hover:underline">
                  View Events →
                </Link>
              </div>
            </CardContent>
          </Card>

          {/* Card 3 */}
          <Card className="hover:border-zinc-700">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <Badge variant="secondary" className="text-[11px]">
                  Culinary Arts
                </Badge>
                <Badge
                  variant="default"
                  className="bg-green-950 text-green-400 border-green-800 text-[11px]"
                >
                  84% Match
                </Badge>
              </div>
              <CardTitle className="mt-2 text-lg">Artisan Bread Baking</CardTitle>
              <CardDescription>
                Wild yeast sourdough fermentation, Dutch oven baking, and crumb structure.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex items-center justify-between border-t border-zinc-800/80 pt-3 text-xs text-zinc-400">
                <span>3 Active Local Events</span>
                <Link href="/events?hobby=baking" className="text-green-400 hover:underline">
                  View Events →
                </Link>
              </div>
            </CardContent>
          </Card>
        </div>
      </section>

      {/* ── UPCOMING EVENTS WITH CAPACITY PROGRESS ── */}
      <section className="container mx-auto max-w-7xl px-4 sm:px-6">
        <div className="flex items-center justify-between pb-6">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-white">
              Upcoming Events Near You
            </h2>
            <p className="text-xs text-zinc-400 mt-1">
              Guaranteed zero-overbooking with PostgreSQL interactive ACID transactions
            </p>
          </div>
          <Link
            href="/events"
            className="flex items-center space-x-1 text-xs font-semibold text-green-400 hover:text-green-300"
          >
            <span>View All Events</span>
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {/* Event 1 */}
          <Card className="flex flex-col justify-between hover:border-zinc-700">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <Badge variant="outline" className="border-zinc-800 text-zinc-300">
                  Sat, Dec 5 • 10:00 AM
                </Badge>
                <span className="flex items-center text-xs text-zinc-400">
                  <MapPin className="mr-1 h-3 w-3 text-green-400" />
                  Mission Cliffs, SF
                </span>
              </div>
              <CardTitle className="mt-2.5 text-lg">Morning Bouldering & Coffee Session</CardTitle>
              <CardDescription>
                All climbing skill levels welcome. We will climb V1-V6 problems then grab espresso
                nearby.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {/* Capacity Bar */}
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-zinc-400">Capacity: 12 / 15 attending</span>
                  <span className="font-semibold text-green-400">3 spots left</span>
                </div>
                <Progress value={80} indicatorColor="bg-green-500" />
              </div>

              <div className="flex items-center justify-between border-t border-zinc-800/80 pt-3">
                <span className="text-xs text-zinc-400">Host: @alex_climber</span>
                <Link href="/events/1">
                  <Button
                    size="sm"
                    className="h-8 bg-green-600 px-3 text-xs text-white hover:bg-green-700"
                  >
                    RSVP Going
                  </Button>
                </Link>
              </div>
            </CardContent>
          </Card>

          {/* Event 2 */}
          <Card className="flex flex-col justify-between hover:border-zinc-700">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <Badge variant="outline" className="border-zinc-800 text-zinc-300">
                  Sun, Dec 6 • 4:30 PM
                </Badge>
                <span className="flex items-center text-xs text-zinc-400">
                  <MapPin className="mr-1 h-3 w-3 text-green-400" />
                  Presidio Overlook, SF
                </span>
              </div>
              <CardTitle className="mt-2.5 text-lg">Golden Hour Sunset Photowalk</CardTitle>
              <CardDescription>
                Bring your digital camera, mirrorless or film gear for bridge views and golden light
                portraits.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-zinc-400">Capacity: 18 / 20 attending</span>
                  <span className="font-semibold text-green-400">2 spots left</span>
                </div>
                <Progress value={90} indicatorColor="bg-green-500" />
              </div>

              <div className="flex items-center justify-between border-t border-zinc-800/80 pt-3">
                <span className="text-xs text-zinc-400">Host: @elena_photo</span>
                <Link href="/events/2">
                  <Button
                    size="sm"
                    className="h-8 bg-green-600 px-3 text-xs text-white hover:bg-green-700"
                  >
                    RSVP Going
                  </Button>
                </Link>
              </div>
            </CardContent>
          </Card>

          {/* Event 3 (Sold Out Showcase) */}
          <Card className="flex flex-col justify-between border-zinc-800/80 bg-zinc-950/60">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <Badge variant="outline" className="border-zinc-800 text-zinc-300">
                  Tue, Dec 8 • 6:00 PM
                </Badge>
                <span className="flex items-center text-xs text-zinc-400">
                  <MapPin className="mr-1 h-3 w-3 text-zinc-500" />
                  Clayworks Studio, SF
                </span>
              </div>
              <CardTitle className="mt-2.5 text-lg text-zinc-300">
                Wheel Throwing Ceramics Workshop
              </CardTitle>
              <CardDescription className="text-zinc-500">
                Hands-on pottery throwing, centering clay, and trimming cylindrical mugs.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-zinc-400">Capacity: 8 / 8 attending</span>
                  <span className="font-semibold text-red-400">Event Full</span>
                </div>
                <Progress value={100} indicatorColor="bg-red-500" />
              </div>

              <div className="flex items-center justify-between border-t border-zinc-800/80 pt-3">
                <span className="text-xs text-zinc-500">Host: @pottery_sarah</span>
                <Button
                  size="sm"
                  disabled
                  variant="outline"
                  className="h-8 border-zinc-800 text-xs text-zinc-500"
                >
                  Capacity Full
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </section>

      {/* ── PLATFORM ENGINEERING ARCHITECTURE ── */}
      <section className="border-t border-zinc-800 bg-zinc-950 py-16">
        <div className="container mx-auto max-w-7xl px-4 sm:px-6">
          <div className="text-center">
            <Badge variant="outline" className="border-zinc-800 text-zinc-400 text-xs">
              Microservices Architecture
            </Badge>
            <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-white">
              Engineered for Resilience & Scale
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-xs text-zinc-400">
              Zero monolithic bottlenecks. Every domain service is isolated with its own storage
              engine.
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-3">
            <Card>
              <CardHeader>
                <div className="flex h-10 w-10 items-center justify-center rounded-md border border-zinc-800 bg-zinc-900 text-green-400">
                  <CheckCircle2 className="h-5 w-5" />
                </div>
                <CardTitle className="mt-4 text-base">ACID RSVP Ceilings</CardTitle>
                <CardDescription className="text-xs">
                  PostgreSQL interactive serializable transactions prevent race conditions.
                  Overbooking is mathematically impossible under high concurrent bursts.
                </CardDescription>
              </CardHeader>
            </Card>

            <Card>
              <CardHeader>
                <div className="flex h-10 w-10 items-center justify-center rounded-md border border-zinc-800 bg-zinc-900 text-green-400">
                  <Cpu className="h-5 w-5" />
                </div>
                <CardTitle className="mt-4 text-base">Opossum Circuit Breakers</CardTitle>
                <CardDescription className="text-xs">
                  Inter-service calls trip fail-fast in 1.2ms during downstream outages. Automatic
                  fallback delivers curated catalogs instead of thread exhaustion.
                </CardDescription>
              </CardHeader>
            </Card>

            <Card>
              <CardHeader>
                <div className="flex h-10 w-10 items-center justify-center rounded-md border border-zinc-800 bg-zinc-900 text-green-400">
                  <Flame className="h-5 w-5" />
                </div>
                <CardTitle className="mt-4 text-base">Python TF-IDF Engine</CardTitle>
                <CardDescription className="text-xs">
                  FastAPI and scikit-learn compute high-dimensional cosine similarity vectors.
                  Reactive Redis invalidation maintains sub-2ms hot cache hits.
                </CardDescription>
              </CardHeader>
            </Card>
          </div>
        </div>
      </section>
    </div>
  );
}
