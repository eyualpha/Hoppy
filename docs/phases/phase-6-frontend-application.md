# Phase 6 — Modern Frontend Application (Weeks 11–12)

> **Goal**: Build an enterprise-grade, modern, and attractive frontend application for the Hoppy platform inside `apps/web`. The frontend connects to the **API Gateway** (`http://localhost:3000`), leveraging **Next.js 15 (App Router)**, **TypeScript**, **Tailwind CSS**, and **shadcn/ui**. It enforces a high-contrast **monochromatic black-and-white base** with a **solid green primary accent** (`#16A34A` / `#22C55E`), with a **strict prohibition against all gradients**.

---

## 📋 Objectives & Core Milestones

- [ ] **Modern Tech Foundation**: Next.js 15 (App Router), React 19, TypeScript 5.5+, Tailwind CSS, and shadcn/ui.
- [ ] **Strict Visual Language**: High-contrast black & white palette (`#000000`, `#ffffff`, `#09090b`, `#18181b`, `#27272a`) paired with solid green primary accents (`#16a34a` / `#22c55e`). **Strictly zero CSS gradients anywhere**.
- [ ] **Complete Microservice Integration**: Unified edge integration through the API Gateway covering all 6 backend services:
  - **User Service (`:4001`)**: JWT auth, profile management, and user interest affinities.
  - **Hobby Service (`:4002`)**: Hierarchical categories, tag directory, and popularity indexing.
  - **Event Service (`:4003`)**: Geospatial nearby search, interactive maps, and ACID RSVP ceiling management (`maxAttendees`).
  - **Notification Service (`:4004`)**: Real-time popover inbox with unread counter and cancellation alerts.
  - **Matching Service (`:4005`)**: Personalized TF-IDF cosine similarity recommendations ("Recommended For You").
  - **Review Service (`:4006`)**: Bayesian rating distributions, reviews listing, and review submission dialogs.
- [ ] **Interactive Geospatial Exploration**: Dual-pane split view combining interactive vector maps (MapLibre GL) with localized event card filters.
- [ ] **Optimistic State Management**: TanStack Query v5 with optimistic mutations for instant RSVP toggling, notification read updates, and review posting with automatic rollback on error.
- [ ] **Type-Safe Validation**: React Hook Form coupled with Zod schemas strictly aligned with backend validation schemas.

---

## 🎨 Design System & Strict Aesthetic Rules

### 🚫 The Zero-Gradient Mandate

- **No linear gradients**: `bg-gradient-to-r`, `bg-gradient-to-b`, etc., are strictly forbidden.
- **No radial or conic gradients**: Surfaces must remain solid, clean, and flat.
- **No gradient borders or gradient text**: Accentuation is achieved purely via solid high-contrast borders (`border-zinc-800`, `border-green-600`), geometric badges, and solid typography.
- **Micro-Interactions**: Hover, active, and focus states utilize solid color switches, crisp border color shifts, or subtle opacity variations.

### Color Tokens & Theme Configuration

```typescript
// tailwind.config.ts / CSS Variables definition
const themeColors = {
  // Base Monochromatic Palette
  background: '#09090b', // Dark mode base (Zinc 950)
  foreground: '#ffffff', // Primary text
  card: {
    DEFAULT: '#18181b', // Solid Zinc 900
    foreground: '#ffffff',
    hover: '#27272a', // Solid Zinc 800
  },
  border: '#27272a', // Crisp 1px solid border (Zinc 800)
  input: '#27272a', // Form field border
  muted: {
    DEFAULT: '#27272a',
    foreground: '#a1a1aa', // Muted secondary text (Zinc 400)
  },

  // Solid Primary Accent (Green)
  primary: {
    DEFAULT: '#22c55e', // Solid Emerald/Green 500
    hover: '#16a34a', // Solid Green 600
    foreground: '#000000', // High contrast black text on green
    subtle: '#052e16', // Deep solid green background for chips
    border: '#15803d', // Solid green border
  },

  // Status Colors (Solid)
  destructive: {
    DEFAULT: '#ef4444', // Solid Red 500 for full capacity & cancellations
    foreground: '#ffffff',
  },
  warning: {
    DEFAULT: '#f59e0b', // Solid Amber 500
    foreground: '#000000',
  },
};
```

---

## 📂 Frontend Directory Structure (`apps/web`)

```
apps/web/
├── app/                                 # Next.js 15 App Router
│   ├── layout.tsx                       # Root layout: ThemeProvider, QueryClientProvider, Toaster
│   ├── page.tsx                         # Landing / Discover page
│   ├── (auth)/
│   │   ├── login/page.tsx               # Login screen
│   │   └── register/page.tsx            # Registration screen
│   ├── events/
│   │   ├── page.tsx                     # Explore events with map split-view
│   │   ├── [id]/page.tsx                # Event details & RSVP action
│   │   └── create/page.tsx              # Multi-step event creation wizard
│   ├── hobbies/
│   │   ├── page.tsx                     # Hobbies catalog with category tabs & tags
│   │   └── [id]/page.tsx                # Hobby details, related events & reviews
│   ├── profile/
│   │   └── page.tsx                     # User profile, RSVP history & hosted events
│   └── onboarding/
│       └── page.tsx                     # Interest affinities selection for TF-IDF matching
│
├── components/                          # React Components
│   ├── ui/                              # shadcn/ui primitive components
│   │   ├── button.tsx
│   │   ├── card.tsx
│   │   ├── badge.tsx
│   │   ├── dialog.tsx
│   │   ├── dropdown-menu.tsx
│   │   ├── sheet.tsx
│   │   ├── tabs.tsx
│   │   ├── progress.tsx
│   │   ├── command.tsx
│   │   ├── popover.tsx
│   │   ├── avatar.tsx
│   │   └── skeleton.tsx
│   ├── layout/                          # Global layout elements
│   │   ├── header.tsx                   # Main navigation, logo & quick actions
│   │   ├── footer.tsx                   # Minimalist footer
│   │   └── search-command.tsx           # Global Cmd+K command palette
│   ├── events/                          # Event domain components
│   │   ├── event-card.tsx               # Event card with capacity progress bar
│   │   ├── event-map.tsx                # MapLibre GL interactive map
│   │   ├── rsvp-action-button.tsx       # Optimistic RSVP toggle button
│   │   └── attendee-list.tsx            # Attendee avatars with remaining spots
│   ├── hobbies/                         # Hobby domain components
│   │   ├── hobby-card.tsx               # Card with popularity rating & category chip
│   │   ├── category-tabs.tsx            # Category taxonomy filter pills
│   │   └── interest-selector.tsx        # Interactive interest tag picker
│   ├── matching/                        # Recommendation components
│   │   └── recommendations-feed.tsx     # "For You" carousel with match confidence %
│   ├── reviews/                         # Review domain components
│   │   ├── review-card.tsx              # Individual review with star display
│   │   ├── review-form-dialog.tsx       # Create review modal
│   │   └── rating-summary.tsx           # Bayesian average & distribution breakdown
│   └── notifications/                   # Notification components
│       └── notification-popover.tsx     # Header bell dropdown with unread badge
│
├── lib/                                 # Shared utilities & configurations
│   ├── api/
│   │   ├── client.ts                    # Axios client with JWT & traceparent injection
│   │   ├── users.ts                     # User Service API calls
│   │   ├── events.ts                    # Event Service API calls
│   │   ├── hobbies.ts                   # Hobby Service API calls
│   │   ├── matching.ts                  # Matching Service API calls
│   │   ├── reviews.ts                   # Review Service API calls
│   │   └── notifications.ts             # Notification Service API calls
│   ├── hooks/                           # Custom React Query & UI hooks
│   │   ├── use-events.ts
│   │   ├── use-hobbies.ts
│   │   ├── use-recommendations.ts
│   │   ├── use-notifications.ts
│   │   └── use-reviews.ts
│   └── utils.ts                         # Tailwind cn helper & formatters
│
├── store/                               # Zustand client state stores
│   ├── auth.store.ts                    # User session, JWT tokens, profile state
│   └── filters.store.ts                 # Global search, geospatial coordinates, radius
│
├── public/                              # Static assets, SVG icons, and map markers
├── tailwind.config.ts                   # Tailwind configuration (Zinc base + Green accent)
├── tsconfig.json                        # Strict TypeScript config
└── package.json                         # Dependencies & Next.js scripts
```

---

## 🧩 Key Screen & Feature Breakdown

### 1. Home / Discover (`/`)

- **Minimalist Hero**:
  - High-impact headline: _"Find your next obsession. Connect in real life."_
  - Solid search input box with location auto-detection, category selector, and "Find Events" button.
- **Personalized "Recommended For You" Section**:
  - Directly powered by the Python **Matching Service** via `/api/recommendations/:userId`.
  - Displays top-matched hobbies with TF-IDF similarity percentages (e.g. `96% Match`) based on the user's saved interests.
  - Gracefully renders the Gateway's curated popular fallback catalog if the user is unauthenticated or the matching engine is warming up.
- **Nearby Events Quick Grid**:
  - Displays the 6 closest events using the browser's geolocation and Event Service's `/api/events/nearby` geospatial index.
- **Trending Hobbies Carousel**:
  - Ranked by popularity score from the Hobby Service.

### 2. Events Explore & Geospatial Map (`/events`)

- **Dual-Pane Split Layout**:
  - **Left Pane (55% desktop width)**: Interactive **MapLibre GL** vector map using a dark minimalist tile style (e.g., Carto Dark / Positron) with solid green event pins. Hovering an event pin highlights the card; clicking zooms into the event location.
  - **Right Pane (45% desktop width)**: Scrollable feed of event cards with sorting and pagination.
- **Filter Toolbar**:
  - Search input (text search against event title/description).
  - Category selector dropdown (Hiking, Climbing, Pottery, Tech, Music, etc.).
  - Distance slider / radius selector (`5 km`, `15 km`, `25 km`, `50 km`).
  - "Open Spots Only" toggle filter.
- **Event Card Anatomy**:
  - Title, host avatar & username, category badge.
  - Date & Time with calendar icon, distance (e.g. `2.4 km away`).
  - **Capacity Indicator**: Horizontal progress bar showing `currentAttendees / maxAttendees`.
    - Normal state: Solid green indicator.
    - Capacity ceiling reached ($100\%$): Solid red indicator with a `"Sold Out / Full"` badge.
  - Quick RSVP button (`Going`, `Maybe`).

### 3. Event Detail & Real-Time RSVP (`/events/[id]`)

- **Event Header**:
  - High-contrast title, organizer badge, creation timestamp, and status tag (`PUBLISHED`, `CANCELLED`).
  - Mini static map snippet showing event coordinates.
- **ACID RSVP Widget**:
  - Prominent card with live attendee counter and progress bar.
  - RSVP button group:
    - `"Going"`: Solid Green button.
    - `"Maybe"`: Solid Zinc button.
    - `"Cancel RSVP"`: Destructive red outlined button if already RSVP'd.
  - Instant optimistic UI update with automatic rollback if Event Service returns a 409 Conflict (capacity ceiling reached).
- **Attendees Grid**:
  - Avatars of confirmed participants with host badge.
- **Community Reviews & Ratings**:
  - Bayesian average rating display (e.g. `4.8 ★` across 24 reviews).
  - List of reviews with ratings and comments.
  - `"Write a Review"` button opening a review submission modal.

### 4. Hobbies Directory (`/hobbies` and `/hobbies/[id]`)

- **Category Navigation**:
  - Horizontal scrollable tab pills for categories (Outdoors, Creative Arts, Sports & Fitness, Tech, Culinary, Wellness).
- **Dynamic Tag Cloud**:
  - Interactive tags (e.g. `#bouldering`, `#ceramics`, `#photography`, `#sourdough`) allowing instant tag-based filtering.
- **Hobby Detail Page**:
  - Full description and taxonomy tree breadcrumbs.
  - Active events currently scheduled for this hobby.
  - User interest toggle button: `"+ Add to My Interests"` (immediately dispatches a profile update to User Service and invalidates recommendation cache).

### 5. Profile & Interest Onboarding (`/profile` and `/onboarding`)

- **User Profile Header**:
  - Avatar, display name, bio, registration date.
  - Statistics: Total events attended, events hosted, reviews written.
- **Interactive Interests Selector (The Recommendation Engine Driver)**:
  - Multi-select interactive pills allowing users to select and customize their interests from the hobby catalog.
  - Updates `interests: string[]` in the User Service, which publishes `user.updated` to RabbitMQ, triggering the Python Matching Service to recalculate TF-IDF affinity vectors.
- **Activity Tabs**:
  - `"My RSVPs"`: Upcoming events the user is attending.
  - `"Hosted Events"`: Events created by the user with attendee management and cancellation controls.
  - `"My Reviews"`: Reviews written by the user.

### 6. Notifications Center (`Popover` in Header)

- Notification bell with a **solid green badge** showing unread count.
- Popover dropdown rendering:
  - Welcome notifications.
  - Event cancellation notices (highlighted in solid red).
  - New review alerts for hosted events.
- Actions: `"Mark all as read"` button and single-click to mark individual notifications read.

---

## 🛠️ Implementation Phases (Phase-by-Phase Roadmap)

We will execute the implementation across **7 focused phases**:

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                        PHASE-BY-PHASE IMPLEMENTATION PLAN                              │
├─────────────┬──────────────────────────────────────────────────────────────────────────┤
│ Phase 6.1   │ Project Scaffolding & Design System Foundation                           │
│             │ • Initialize `apps/web` with Next.js 15, TypeScript & Tailwind CSS       │
│             │ • Install shadcn/ui primitives (`button`, `card`, `badge`, `dialog`, etc)│
│             │ • Configure strict black & white palette with solid green primary tokens │
│             │ • Add layout shells (Header, Navigation, Footer, ThemeProvider)          │
├─────────────┼──────────────────────────────────────────────────────────────────────────┤
│ Phase 6.2   │ Gateway API Client, Session Store & Authentication                       │
│             │ • Axios/Ky client with JWT interceptor & correlation ID propagation      │
│             │ • Zustand `auth.store.ts` managing tokens, session persistence & profile │
│             │ • Login and Register modal dialogs & dedicated auth pages                │
│             │ • Form validation via React Hook Form & Zod matching User Service schemas│
├─────────────┼──────────────────────────────────────────────────────────────────────────┤
│ Phase 6.3   │ Hobbies Catalog & Category Taxonomies                                    │
│             │ • TanStack Query hook `useHobbies` supporting category, tag & search     │
│             │ • Hobbies grid view, category tabs, and dynamic tag filter cloud         │
│             │ • Hobby detail page with related events and popularity stats             │
├─────────────┼──────────────────────────────────────────────────────────────────────────┤
│ Phase 6.4   │ Event Discovery, Geospatial Maps & Optimistic RSVPs                      │
│             │ • Events explore page with MapLibre GL split-view and distance filters   │
│             │ • Event detail view with capacity progress bar & attendees list          │
│             │ • Optimistic RSVP mutation (`Going`/`Maybe`/`Cancel`) with rollback logic│
│             │ • Multi-step Event Creation Wizard with map pin location picker          │
├─────────────┼──────────────────────────────────────────────────────────────────────────┤
│ Phase 6.5   │ Python Matching Recommendations & Interest Onboarding                    │
│             │ • "Recommended For You" feed powered by TF-IDF cosine similarity         │
│             │ • User Interest Affinity onboarding picker                               │
│             │ • Proactive Redis cache invalidation handling and fallback UI state      │
├─────────────┼──────────────────────────────────────────────────────────────────────────┤
│ Phase 6.6   │ Real-Time Notifications & Community Reviews                              │
│             │ • Notification bell popover with unread counter and mark-read mutations  │
│             │ • Event & Hobby review submission sheet with star rating selector        │
│             │ • Bayesian average rating breakdown and review cards listing             │
├─────────────┼──────────────────────────────────────────────────────────────────────────┤
│ Phase 6.7   │ Polish, Verification & Production Packaging                              │
│             │ • Zero-gradient audit across all CSS, Tailwind classes, and components   │
│             │ • Mobile responsiveness & keyboard accessibility validation              │
│             │ • Multi-stage production Dockerfile (`apps/web/Dockerfile`)              │
│             │ • End-to-end user flow verification against the live 7-service backend   │
└─────────────┴──────────────────────────────────────────────────────────────────────────┘
```

---

## 🧪 Verification & Acceptance Criteria

Before declaring the frontend production-ready, it must satisfy all criteria:

1. **Design Conformance**:
   - Primary color is **Green** (`#16A34A` / `#22C55E`).
   - Base palette is **Black and White** (high-contrast monochrome).
   - **Zero CSS gradients**: Automated grep check (`grep -rn "gradient" apps/web/src`) yields 0 occurrences.
   - Built with **shadcn/ui** components.
2. **Backend Integration**:
   - All network traffic flows through the API Gateway on port `3000`.
   - W3C `traceparent` and `x-correlation-id` headers are injected into every outgoing request.
   - Authentication tokens are preserved across page reloads and cleanly passed via Bearer auth.
3. **Core User Flows**:
   - A user can register, log in, select interest tags, and see personalized TF-IDF recommendations.
   - A user can browse hobbies by category and tag.
   - A user can explore events on an interactive map with radius filters.
   - A user can create an event and RSVP to events with real-time optimistic capacity updates.
   - A user receives in-app notifications when events are cancelled or when they register.
   - A user can write reviews and view aggregate Bayesian ratings.
4. **Code Quality**:
   - `npm run lint` and `npm run build` pass with zero errors in `apps/web`.
   - Strict TypeScript checking (`noImplicitAny`, strict null checks).
