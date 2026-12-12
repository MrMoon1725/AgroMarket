# DESIGN.md — Surco Directo

> **Production Architecture, Visual Design System, Mobile-Native UX Specification, Strict RBAC Screen Flows (`PRODUCER` / `BUYER`), PostgreSQL ACID Schema, and Project Folder Structure.**
>
> **Core Mandate**: Zero demo mode, zero fabricated data, strict immutable role separation enforced in both UI and API (`403 Forbidden`), producer residential privacy, Google Maps delivery pinning, signed PSE webhooks with atomic stock deduction and Escrow custody, and native-grade mobile PWA ergonomics.

---

## 1. Visual Design System

### 1.1 Design Constitution & Order of Resolution

Every interface decision follows a strict priority hierarchy derived from our design engineering principles (`impeccable`, `design-taste-frontend`, `apple-design`, `mobile-native`, `emil-design-eng`, `break-ui`, `a11y-debugging`):

1. **Functional Integrity**: Every visible control executes a real workflow backed by PostgreSQL. No dead clicks, mock counters, or simulated payment shortcuts. New accounts display honest, actionable empty states.
2. **Legibility & Accessibility (WCAG AA)**: Minimum `4.5:1` contrast for normal text and `3:1` for large text and UI controls across both Light and Dark themes; visible `focus-visible` rings; touch hitboxes `>= 44×44px` (`48px` for primary mobile CTAs); strict `prefers-reduced-motion` support.
3. **Layout Resilience (`break-ui`)**: Seamless adaptation from mobile (`375px–430px`) to desktop (`1440px`, `max-w-7xl` or persistent sidebar shell) with zero horizontal overflow and deliberate truncation for long agricultural names and rural locations.
4. **Spatial & Typographic Math**: Container padding always `>=` inner child gap (min `16px`); button horizontal padding `~2×` vertical padding; nested border radius follows `r_inner = r_outer - padding`.
5. **Restrained Editorial Botanical Aesthetic**:
   - **Zero-Pill Metadata Discipline**: Static metadata (municipality, department, harvest date, unit weight, escrow label) renders as crisp inline text separated by `·`, never wrapped in colored pill capsules or badge clusters. Interactive filters use clean segmented `<button>` bars.
   - **Single-Elevation Surfaces**: Never nest bordered cards inside bordered cards and never use thick left accent bars (`border-l-4`). Separate groups with generous whitespace (`24px–32px`) and `1px` hairline borders.
   - **No Hue-Only State Signaling**: Every semantic status (`HELD`, `RELEASED`, `IN_TRANSIT`, `DELIVERED`, validation errors) pairs color with an explicit text label and a functional icon.

---

### 1.2 Color Tokens & Dual-Theme Architecture (Light / Dark)

Configured in Tailwind CSS v4 with `@custom-variant dark (&:where(.dark, .dark *));` directly beneath `@import "tailwindcss";` so toggling `.dark` on `<html>` (persisted in `users.theme_preference`) never produces split-brain contrast failures.

#### 60-30-10 Color Allocation
- **60% Neutral Canvas**: Low-saturation cool botanical neutrals (`< 5%` saturation; avoids warm-cream/terracotta clichés).
- **30% Structural Surfaces**: Crisp elevated surfaces and hairline borders (`<= 7%` luminance delta in Light mode; `<= 12%` in Dark mode).
- **10% High-Intent Brand Accent**: Deep botanical forest green focused strictly on primary CTAs, active tabs, and focus rings.

| Token | Role | Light Mode (`:root`) | Dark Mode (`.dark`) | Contrast / Usage |
| :--- | :---: | :--- | :--- | :--- |
| `--bg-canvas` | 60% | `#F7F8F6` | `#0D110F` | Primary page canvas |
| `--bg-surface` | 30% | `#FFFFFF` | `#141B17` | Cards, bottom sheets, topbar, sidebar |
| `--bg-subtle` | 30% | `#EEF1EC` | `#1C2520` | Segmented tracks, skeletons, secondary fills |
| `--bg-elevated` | — | `#FFFFFF` | `#1F2A24` | Drawers, popovers, Sonner toasts |
| `--border-hairline` | — | `#DFE4DC` | `#27332C` | `1px` structural borders and dividers |
| `--border-strong` | — | `#C4CEC0` | `#3A4B41` | Input outlines, hover borders, table rules |
| `--fg-primary` | — | `#121814` | `#F1F5F2` | Headlines, body text (`> 14:1` AAA) |
| `--fg-secondary` | — | `#435148` | `#A9BCB0` | Subtitles, form labels (`> 6.5:1` AA+) |
| `--fg-muted` | — | `#5E6D64` | `#83968A` | Metadata, placeholders (`>= 4.6:1` AA) |
| `--brand-primary` | 10% | `#1B5E3A` | `#34A86B` | Primary CTA, active nav indicator, focus ring |
| `--brand-primary-hover` | — | `#14482C` | `#42BE7D` | Primary hover state |
| `--brand-primary-fg` | — | `#FFFFFF` | `#07160E` | Text/icons on `--brand-primary` (`> 7.2:1`) |
| `--brand-tint` | — | `#E8F3EC` | `#142D20` | Active row/option subtle tint |
| `--status-success` | Semantic | `#15803D` | `#4ADE80` | `DELIVERED`, Escrow `RELEASED`, 2FA active |
| `--status-success-bg` | — | `#EDF8F1` | `#10281B` | Soft success surface |
| `--status-warning` | Semantic | `#B45309` | `#FBBF24` | `PREPARING`, Escrow `HELD`, low stock |
| `--status-warning-bg` | — | `#FEF6E7` | `#2B2110` | Soft warning/custody surface |
| `--status-info` | Semantic | `#1D4ED8` | `#60A5FA` | `IN_TRANSIT`, PSE payment in flight |
| `--status-info-bg` | — | `#EFF5FF` | `#122038` | Soft informational surface |
| `--status-danger` | Semantic | `#B91C1C` | `#F87171` | Validation error, PSE declined, out of stock, `403` |
| `--status-danger-bg` | — | `#FEF0F0` | `#2E1517` | Soft destructive surface |
| `--scrim-media` | — | `rgba(13,17,15,0.78)` | `rgba(13,17,15,0.84)` | Photo overlay scrim (`>= 4.5:1`) |

#### Copy-Ready CSS Token Block

```css
@import "tailwindcss";
@custom-variant dark (&:where(.dark, .dark *));

:root {
  color-scheme: light;
  --bg-canvas: #f7f8f6;
  --bg-surface: #ffffff;
  --bg-subtle: #eef1ec;
  --bg-elevated: #ffffff;
  --border-hairline: #dfe4dc;
  --border-strong: #c4cec0;
  --fg-primary: #121814;
  --fg-secondary: #435148;
  --fg-muted: #5e6d64;
  --brand-primary: #1b5e3a;
  --brand-primary-hover: #14482c;
  --brand-primary-fg: #ffffff;
  --brand-tint: #e8f3ec;
  --status-success: #15803d;
  --status-success-bg: #edf8f1;
  --status-warning: #b45309;
  --status-warning-bg: #fef6e7;
  --status-info: #1d4ed8;
  --status-info-bg: #eff5ff;
  --status-danger: #b91c1c;
  --status-danger-bg: #fef0f0;
  --shadow-overlay: 0 12px 32px -8px rgba(18, 24, 20, 0.14);
}

.dark {
  color-scheme: dark;
  --bg-canvas: #0d110f;
  --bg-surface: #141b17;
  --bg-subtle: #1c2520;
  --bg-elevated: #1f2a24;
  --border-hairline: #27332c;
  --border-strong: #3a4b41;
  --fg-primary: #f1f5f2;
  --fg-secondary: #a9bcb0;
  --fg-muted: #83968a;
  --brand-primary: #34a86b;
  --brand-primary-hover: #42be7d;
  --brand-primary-fg: #07160e;
  --brand-tint: #142d20;
  --status-success: #4ade80;
  --status-success-bg: #10281b;
  --status-warning: #fbbf24;
  --status-warning-bg: #2b2110;
  --status-info: #60a5fa;
  --status-info-bg: #122038;
  --status-danger: #f87171;
  --status-danger-bg: #2e1517;
  --shadow-overlay: 0 16px 40px -8px rgba(0, 0, 0, 0.55);
}
```

---

### 1.3 Typography System (2+1 Rule)

| Layer | Font Family | Weights | Scale & Line Height | Rules |
| :--- | :--- | :---: | :--- | :--- |
| **Display & Headings** | `Bricolage Grotesque` | `600`, `700` | H1: `clamp(1.75rem, 3vw, 2.5rem)` / `1.15`<br>H2: `1.25rem–1.5rem` / `1.25`<br>H3: `1.0625rem` / `1.3` | `text-wrap: balance`, `tracking-tight`, no all-caps shouting, no orphan trailing words |
| **Body & Controls** | `Plus Jakarta Sans` | `400`, `600` | Body: `15px–16px` / `1.55`<br>Label: `13px–14px` / `1.35`<br>Meta: `12px–13px` / `1.35` | Dark-mode optical compensation (`tracking-[0.01em]`), prose measure `65–72ch` |
| **Tabular Data & Codes** | `JetBrains Mono` | `500`, `600` | Table/Price: `13px–15px`<br>KPI Metric: `24px–28px`<br>OTP Digit: `24px` | Mandatory `font-variant-numeric: tabular-nums` on COP prices, stock counts, tracking guides, dates, and 6-digit OTPs |

---

### 1.4 Spacing, Border Radii, Elevation & Z-Index Scale

- **4px Spatial Grid**: `4`, `8`, `12`, `16`, `20`, `24`, `32`, `40`, `48`, `64px`.
  - Card container padding: `16px` mobile (`p-4`), `20px–24px` desktop (`p-5`/`p-6`), always `>=` internal child gap.
  - Marketplace grid gaps: `16px` mobile (`gap-4`), `24px` desktop (`gap-6`).
- **Nested Radius Scale**:
  - Inputs, buttons, segmented controls: `12px` (`rounded-xl`).
  - Surface cards & panels: `16px` (`rounded-2xl`); inner media inset by `4px` uses `12px` (`rounded-xl`).
  - Mobile Bottom Sheets: `24px` top corners (`rounded-t-3xl`).
  - Profile avatars: `9999px` (`rounded-full`).
- **Z-Index Layers**:
  - `z-10`: Sticky section filters / PDP sticky column.
  - `z-30`: Sticky Topbar (`52px` mobile / `64px` desktop).
  - `z-40`: Mobile fixed Bottom Tab Bar (`60px + pb-safe`) / Sticky mobile checkout CTA bar.
  - `z-50`: Bottom Sheets, Modals, Settings Drawer.
  - `z-60`: Sonner Toast notifications & Offline indicator.

---

### 1.5 Base Component Specifications

#### Buttons (`Button`)
- **Sizing & Hitboxes**: Minimum `44px` height on desktop, `48px` for primary mobile CTAs; icon-only buttons wrapped in `min-h-[44px] min-w-[44px]`; horizontal padding `~2×` vertical (`px-5 py-2.5`); strictly single-line (`whitespace-nowrap shrink-0`).
- **Variants**:
  - `Primary`: `--brand-primary` fill + `--brand-primary-fg` label. Strictly **one** dominant primary CTA per viewport frame.
  - `Secondary`: `--bg-subtle` fill + `--fg-primary` label + `1px solid var(--border-hairline)`.
  - `Outline / Ghost`: Transparent background with `--border-strong` border or hover fill `--bg-subtle`.
  - `Destructive`: `--status-danger` or `--status-danger-bg` + `--status-danger` text; irreversible actions always require explicit confirmation.
- **Tactile & Loading Feedback**: `active:scale-[0.98]` (`150ms`), inline spinner preserving button width to prevent layout shift, visible `focus-visible` ring.

#### Form Inputs, Selects & 6-Digit 2FA OTP (`Input`, `OTPInput`)
- **Geometry**: `48px` mobile height (`44px` desktop), `16px` input font size on mobile (prevents iOS Safari auto-zoom), persistent visible `<label>` above field.
- **Validation**: Inline error text + alert icon in `--status-danger` wired via `aria-invalid="true"` and `aria-describedby`. Never silently block submission without indicating invalid fields.
- **2FA OTP Component**: 6 discrete `JetBrains Mono` cells (`inputMode="numeric"`, `autocomplete="one-time-code"`), full paste support, live `05:00` countdown in `tabular-nums`, and explicit remaining-attempts readout (`max 5 attempts`).

#### Cards (`Card`)
- **Product Card (`BUYER` Catalog)**:
  - Uniform `4:3` image occupying `65%–75%` of visual weight with `object-cover`, `referrerPolicy="no-referrer"`, and resilient botanical fallback container (zero broken images).
  - Fixed field order across every card so baselines align cleanly across columns:
    1. Unboxed metadata line: `Municipio, Departamento · Unidad` (`12px --fg-muted`, `truncate`).
    2. Product title (`16px font-semibold --fg-primary`, `line-clamp-2`).
    3. Producer / farm name (`13px --fg-secondary`, `truncate`).
    4. Footer row: COP price (`JetBrains Mono tabular-nums`) + available stock + `44×44px` quick-add button.
- **Order / Dispatch Card**: Monospace order code (`#SD-...`), creation date, explicit status (icon + text), Escrow custody label (`Retenido en custodia` / `Liberado`), item summary, and single next-step CTA.
- **Operational Metric Card (`PRODUCER`)**: Flat `1px` surface, concise label, `24–28px JetBrains Mono tabular-nums` value, and real context subtitle (period or order count).

#### Bottom Sheets & Desktop Drawers (`BottomSheet`, `Drawer`)
- **Mobile (`< 768px`)**: Anchored `rounded-t-3xl` sheet with centered drag handle (`w-10 h-1.5 rounded-full`), backdrop `bg-black/50`, internal scroll (`overscroll-behavior: contain`), and sticky footer CTA padded with `env(safe-area-inset-bottom)`.
- **Desktop (`>= 768px`)**: Centered modal (`max-w-lg` / `max-w-2xl`) for focused forms, or right-hand `440px` slide-over drawer for the Profile & Settings Center.

---

### 1.6 Mobile-Native, Motion, Notifications, Stress-Testing & Accessibility Guidelines

| Discipline / Skill | Mandatory Engineering & UX Rules |
| :--- | :--- |
| **`mobile-native`** | • **Thumb-Zone Ergonomics**: Primary navigation and primary action buttons reside in the bottom 40% natural reach zone.<br>• **15% Sticky Surface Cap**: Mobile Topbar (`52px`) + Bottom Tab Bar (`60px`) = `112px` (`13.2%` of `844px` viewport), preserving `>= 85%` scrollable content space.<br>• Native feel: `viewport-fit=cover`, `env(safe-area-inset-*)`, `touch-action: manipulation`, standalone PWA manifest, in-app install button (Android/Desktop prompt + iOS Safari guided sheet), and non-intrusive offline connectivity banner. |
| **`emil-design-eng` & `apple-design`** | • Snappy micro-interactions (`120–180ms`), damped spring curves without cartoonish bounce, subtle press scale (`0.98`), coherent spatial transitions, and honest pending states (never fake optimistic confirmation for PSE webhooks or ACID stock writes). |
| **`ask-sonner`** | • Stacked `sonner` toasts (max 3 visible), swipe-to-dismiss, contextual action button (e.g., *"Ver carrito"*), `aria-live="polite"`, anchored at `top-center` below safe-area on mobile so toasts never collide with the bottom tab bar or sticky checkout CTA. |
| **`animate`, `choreograph`, `gestures`, `animation-performance`** | • **Compositor-Only Rule**: Animate strictly `transform` and `opacity`. Never animate layout properties (`width`, `height`, `top`, `left`, `margin`).<br>• **Easing**: `cubic-bezier(0.16, 1, 0.3, 1)` (`150–200ms` micro-feedback; `280ms` sheet open; `200ms` sheet dismiss).<br>• **Gestures**: Bottom sheets track vertical drag 1:1 via `translateY`, dismissing smoothly when dragged `> 30%` height or flicked at `> 500px/s`, snapping back otherwise.<br>• **Choreography**: Subtle `<= 30ms` list stagger capped at `180ms`; critical content is immediately interactive in the DOM (zero scroll-reveal gating).<br>• **Reduced Motion**: `prefers-reduced-motion: reduce` collapses translations into instant `<= 100ms` opacity fades. |
| **`break-ui`** | • Verified against real long Colombian agricultural strings (e.g., *"Asociación Agroecológica de Pequeños Productores La Esperanza del Alto Magdalena — Vereda San José de la Montaña, Santa Rosa de Cabal, Risaralda"*) using `min-w-0`, `truncate`, and `line-clamp-2`.<br>• Large COP figures (`$ 18.450.000`) stay single-line in `tabular-nums`.<br>• Explicit empty, loading (geometry-matched skeletons `<= 2px` delta), and error states for every view. |
| **`a11y-debugging`** | • Native semantic landmarks (`<header>`, `<nav>`, `<main>`, `<dialog>`, `<button>`, `<label>`); zero clickable `<div>`s.<br>• Focus trapping + `Escape` dismissal on all sheets/modals.<br>• Verified AA contrast in Light & Dark modes, `>= 44×44px` touch targets, `>= 8px` spacing between adjacent controls. |

---

## 2. Strict Role-Separated Screen Architecture (`PRODUCER` vs `BUYER`)

### 2.1 Immutable RBAC Access Matrix (UI + API `403 Forbidden`)

The account role (`BUYER` or `PRODUCER`) is chosen once during registration, locked permanently in PostgreSQL (rejecting any role mutation), and enforced across both client navigation guards and Express middleware (`requireRole`):

| Feature / Route | `BUYER` | `PRODUCER` | Backend Guard |
| :--- | :---: | :---: | :--- |
| Marketplace Catalog & Lot Detail (`/market`, `/market/:id`) | Allowed | **Blocked** (redirect `/producer/overview`) | `GET /api/buyer/catalog*` -> `403` |
| Shopping Cart & PSE Checkout (`/cart`, `/checkout`) | Allowed | **Blocked** | `/api/buyer/cart*`, `/api/buyer/checkout*` -> `403` |
| Buyer Delivery Addresses / Google Maps (`/addresses`) | Allowed | **Hidden / Blocked** | `/api/buyer/addresses*` -> `403` |
| Buyer Orders & Post-Delivery Ratings (`/orders`) | Allowed | **Blocked** | `/api/buyer/orders*`, `/api/buyer/reviews*` -> `403` |
| Producer Operational Dashboard (`/producer/overview`) | **Blocked** (redirect `/market`) | Allowed | `GET /api/producer/overview` -> `403` |
| Lot & Inventory Management (`/producer/inventory`) | **Blocked** | Allowed (owner-only Anti-IDOR) | `/api/producer/products*` -> `403` |
| Dispatch & Order Fulfillment (`/producer/orders`) | **Blocked** | Allowed (owner-only Anti-IDOR) | `/api/producer/orders*` -> `403` |
| Sales & Escrow Settlements (`/producer/settlements`) | **Blocked** | Allowed (owner-only Anti-IDOR) | `/api/producer/settlements*` -> `403` |
| Profile & Settings Center (Topbar Avatar) | Buyer sections | Producer sections | `/api/account/*` role-scoped |

---

### 2.2 Public Auth, Immutable Role Registration & 2FA OTP Flow

```text
[Login /auth/login] ──▶ Email + Password (Argon2id / scrypt verified)
        │
        ├── 2FA Enabled? ── YES ──▶ [Email OTP Challenge] (6 digits · 5 min TTL · max 5 attempts)
        │                                    │
        └── NO ──────────────────────────────┴──▶ Short-lived JWT (15m in memory)
                                                  + Rotating Refresh Cookie (HttpOnly; Secure; SameSite=Strict)
                                                         │
                                        ┌────────────────┴────────────────┐
                                        ▼ (role = BUYER)                  ▼ (role = PRODUCER)
                                    [/market]                     [/producer/overview]

[Register /auth/register]
  Step 1 — Immutable Role Selection:
    [ Comprador (BUYER) ]   |   [ Productor Independiente (PRODUCER) ]
    (Explicit notice: role cannot be changed after registration)

  Step 2 — Role-Specific Form:
    · BUYER:    Full name, email, phone, strong password.
    · PRODUCER: Name / farm or association name, email, phone, strong password,
                Department + Municipality/Town ONLY (NO street/residential address requested).
```

---

### 2.3 `PRODUCER` Role — Navigation & Key Screens

**Navigation Shell (Zero Marketplace, Cart, or Checkout Surfaces):**
- **Mobile PWA**:
  - **Topbar (`52px`)**: Brand (`Surco Directo`) · Truncated active view title · **Clickable Profile Avatar** (opens Settings Center).
  - **Fixed Bottom Tab Bar (`60px + pb-safe`, 4 tabs)**: `Resumen` · `Mis Lotes` · `Despachos` · `Liquidaciones`.
- **Desktop (`>= 1024px`)**:
  - **Fixed Left Sidebar (`248px`)**: Brand + 4 navigation items (`Resumen`, `Mis Lotes`, `Despachos`, `Liquidaciones`).
  - **Topbar (`64px`)**: Contextual breadcrumb · 1 primary CTA (`Nuevo lote`) · **Clickable Profile Avatar**.

```text
                      ┌─────────────────────────────────────────┐
                      │         PRODUCER SHELL (RBAC)           │
                      │   Topbar + Avatar ──▶ [Settings Center] │
                      └───────────────────┬─────────────────────┘
        ┌───────────────────┬─────────────┴─────────────┬──────────────────────┐
        ▼                   ▼                           ▼                      ▼
[1. Dashboard]      [2. Product / Lot Mgmt]    [3. Order Fulfillment]   [4. Sales & Settlements]
/producer/overview  /producer/inventory        /producer/orders         /producer/settlements
 • Real period sales • Search + status filter   • Status tabs:           • Escrow HELD balance
 • Escrow HELD       • Create/Edit Lot Sheet      CONFIRMED              • Escrow RELEASED
 • Escrow RELEASED   • Image upload -> S3/R2      PREPARING              • Real ledger table:
 • Pending dispatches  (MIME + magic bytes)       IN_TRANSIT               gross, fee, net COP
 • Low-stock alerts  • Hybrid logistics config:   DELIVERED              • Registered payout
 • Honest empty state  Local / Carrier / Pickup • Buyer delivery info      bank/wallet link
                       (no private address)       (post-PSE only)          (Settings Center)
                     • Pause / Reactivate       • External carrier name
                                                  + tracking number input
```

#### Screen-by-Screen Specification (`PRODUCER`)
1. **Operational Dashboard (`/producer/overview`)**:
   - 2×2 mobile / 4-column desktop metric strip (`tabular-nums`): Monthly confirmed sales (COP), Escrow Held (`HELD`), Escrow Released (`RELEASED`), and Orders awaiting dispatch.
   - Action queue: Confirmed orders needing preparation + low-stock lots (`<= 5` units) with one-tap jump to edit stock.
   - Zero-data state for new producers with single CTA `Publicar mi primer lote`.
2. **Product & Lot Management (`/producer/inventory`)**:
   - Search bar + segmented filter (`Todos`, `Activos`, `Pausados`, `Agotados`).
   - Dense desktop table / touch list on mobile displaying thumbnail, title, unit (`kg`, `arroba`, `bulto`, `canastilla`), COP price, atomic stock count, and status.
   - Create / Edit Lot Bottom Sheet (mobile) or Slide-Over (desktop): title, category, description, harvest date, unit, price COP, initial stock, up to 4 real photos uploaded via server MIME + magic-byte validation to S3/R2, and hybrid logistics toggles:
     - Local/own delivery (+ fee COP)
     - External carrier (+ fee COP)
     - Agreed pickup point (public meeting point description — never private home address)
3. **Order & Dispatch Management (`/producer/orders`)**:
   - Filterable queue (`CONFIRMED`, `PREPARING`, `IN_TRANSIT`, `DELIVERED`).
   - Order Detail view shows purchased items, chosen logistics method, buyer delivery pin & landmark references (exposed strictly after PSE confirmation), and controlled state transitions:
     - `CONFIRMED -> PREPARING`
     - `PREPARING -> IN_TRANSIT` (requires **carrier name + tracking number** when `logistics_method = EXTERNAL_CARRIER`)
     - `IN_TRANSIT -> DELIVERED` (triggers ACID Escrow release `HELD -> RELEASED`)
4. **Sales & Escrow Settlements (`/producer/settlements`)**:
   - Financial summary bar (`En custodia HELD`, `Liberado RELEASED`, `Pagado PAID_OUT`).
   - Chronological ledger of real `escrow_ledger` rows: Order #, PSE confirmation date, gross COP, platform fee, producer net COP, Escrow state, and release timestamp.
   - Masked payout bank/wallet card linking to Settings Center to update banking details.

---

### 2.4 `BUYER` Role — Navigation & Key Screens

**Navigation Shell (Zero Selling, Inventory, or Dispatch Surfaces):**
- **Mobile PWA**:
  - **Topbar (`52px`)**: Brand (`Surco Directo`) · Active delivery address pill-free selector with chevron (opens quick Address Sheet) · **Clickable Profile Avatar** (opens Settings Center).
  - **Fixed Bottom Tab Bar (`60px + pb-safe`, 4 tabs)**: `Mercado` · `Carrito` (clean numeric count when `> 0`) · `Pedidos` · `Direcciones`.
- **Desktop (`>= 1024px`)**:
  - **Strict 3-Zone Topbar (`64px`)**: Brand `Surco Directo` — Text nav links (`Mercado`, `Pedidos`, `Direcciones`) — Primary action `Carrito (N)` + **Clickable Profile Avatar**.

```text
                      ┌─────────────────────────────────────────┐
                      │           BUYER SHELL (RBAC)            │
                      │   Topbar + Avatar ──▶ [Settings Center] │
                      └───────────────────┬─────────────────────┘
        ┌───────────────────┬─────────────┴─────────────┬──────────────────────┐
        ▼                   ▼                           ▼                      ▼
[1. Catalog & PDP]  [2. Cart & PSE Checkout]   [3. Orders & Ratings]    [4. Google Maps Book]
/market & /:id      /cart ──▶ /checkout        /orders                  /addresses
 • Live search &     • Grouped by producer      • Segmented tabs:        • Saved addresses
   segmented filters   (1 order/escrow each)      Activos / Entregados     (default marker)
 • Uniform 4:3 cards • 44px +/- stock steppers    / Mis calificaciones   • Interactive Google
 • Lot Detail (PDP): • Saved Maps address pick  • 4-stage timeline:        Maps Pin Picker
   Producer shows    • Per-producer logistics     CONFIRMED -> PREPARING   (lat/lng + Places
   ONLY Department     (local/carrier/pickup)     -> IN_TRANSIT ->         New + references)
   & Municipality    • PSE bank + payer doc       DELIVERED
 • Contiguous sticky • Signed PSE webhook ->    • Tracking guide / pickup
   buy module          atomic stock + HELD      • Confirm delivery CTA
                                                • Rate (1–5 ★) on DELIVERED
```

#### Screen-by-Screen Specification (`BUYER`)
1. **Marketplace Catalog (`/market`) & Lot Detail PDP (`/market/:id`)**:
   - Instant search + horizontal scrollable segmented filters (category, producer department, logistics option).
   - 1-col mobile / 2-col tablet / 3-col desktop grid of uniform `4:3` cards. Empty database renders a clear, honest empty state.
   - **Lot Detail (PDP)**: Photo gallery, harvest date, unit, atomic available stock, real producer rating average, producer geographic origin strictly restricted to **Department and Municipality/Town**, supported logistics options, and contiguous purchase module (right sticky panel on desktop; fixed bottom buy bar on mobile).
2. **Shopping Cart (`/cart`)**:
   - Line items grouped automatically by producer (each producer group produces an independent order, logistics flow, and Escrow ledger entry).
   - `44×44px` quantity steppers validated against live PostgreSQL stock, remove action with undo toast, tabular COP breakdown, and `Continuar al pago PSE` CTA.
3. **PSE Checkout & Escrow Custody (`/checkout`)**:
   - Clean vertical sections separated by whitespace:
     1. Delivery address selection (saved Google Maps pin + quick-add trigger).
     2. Logistics selection per producer (local delivery, external carrier, or pickup point).
     3. PSE payment block: bank selector, person type, document type/number, tabular total, and explicit Escrow protection notice (`HELD` until `DELIVERED`).
   - Creates `PENDING_PAYMENT` order(s), initiates real PSE provider session, and transitions to `CONFIRMED` + Escrow `HELD` strictly upon verified signed webhook (`POST /api/webhooks/pse`).
4. **Order Tracking & Ratings History (`/orders`)**:
   - Segmented tabs: `Activos`, `Entregados`, and `Mis calificaciones`.
   - Each order displays a 4-stage visual + accessible timeline (`CONFIRMED -> PREPARING -> IN_TRANSIT -> DELIVERED`), external carrier + copyable tracking guide (or pickup instructions), and Escrow status.
   - Orders in `IN_TRANSIT` expose `Confirmar recepción` so the buyer can confirm arrival and release Escrow (`RELEASED`).
   - Orders in `DELIVERED` without a review expose `Calificar pedido` (Bottom Sheet with 1–5 tactile stars + written review). The `Mis calificaciones` tab lists the buyer's real review history.
5. **Delivery Address Book (`/addresses`)**:
   - Saved address list with default flag and edit/delete actions.
   - Add/Edit Address sheet/modal embedding **Google Maps (`@vis.gl/react-google-maps` + `AdvancedMarkerElement`)** with draggable/tap-to-place pin (`lat`, `lng`), modern Places API (New) address search, and required landmark/delivery reference notes.

---

### 2.5 Shared Topbar Profile & Settings Center

Clicking the user's profile avatar in the Topbar opens a full-height Bottom Sheet on mobile or a `440px` slide-over Drawer / `/settings` view on desktop with role-aware sections:

1. **Profile & Photo**: Avatar upload (validated MIME + magic bytes -> S3/R2), name, phone, email. For `PRODUCER`: farm/brand name, bio, and **Department + Municipality only** (no private address field).
2. **Locations** *(role-scoped)*: `BUYER` manages Google Maps delivery addresses; `PRODUCER` manages regional coverage and public pickup notes.
3. **Payments / Payouts** *(role-scoped)*: `BUYER` manages PSE payer preferences and transaction history; `PRODUCER` configures payout bank account or digital wallet (Nequi/Daviplata/Ahorros/Corriente) stored encrypted at rest.
4. **Appearance**: Persistent `Claro · Oscuro · Sistema` segmented switcher synced with `<html>` and PostgreSQL.
5. **Security & Email 2FA**: Toggle 2FA via 6-digit email OTP (enabling/disabling requires verifying a live 5-minute OTP code, max 5 attempts), password update, and active session revocation.
6. **App & Session**: In-app PWA install button (`beforeinstallprompt` + iOS Safari guide) and `Cerrar sesión` (revokes Refresh Token in PostgreSQL and clears HttpOnly cookie).

---

## 3. PostgreSQL Relational Schema & ACID Integrity

### 3.1 Entity-Relationship Overview

```text
users (id UUID PK, role ENUM 'BUYER'|'PRODUCER' IMMUTABLE, email UQ, password_hash,
       full_name, phone, avatar_url, theme_preference, two_factor_enabled)
 ├── 1:1 ──▶ producer_profiles (user_id PK/FK, farm_or_brand_name, department,
 │                              municipality, bio, payout_bank_name,
 │                              payout_account_type, payout_account_enc, payout_holder_doc)
 │                              [NO exact residential address column]
 ├── 1:N ──▶ refresh_tokens (id, user_id, token_hash UQ, expires_at, revoked_at, ip, ua)
 ├── 1:N ──▶ email_otp_codes (id, user_id, purpose, code_hash, attempts <= 5,
 │                            expires_at [5m], consumed_at)
 ├── 1:N ──▶ buyer_addresses (id, buyer_id, label, recipient_name, recipient_phone,
 │                            department, municipality, formatted_address,
 │                            reference_notes, latitude(9,6), longitude(9,6), is_default)
 └── 1:N ──▶ products (id, producer_id, title, category, description, unit_label,
                       price_cop > 0, stock_quantity >= 0, harvest_date, image_urls JSONB,
                       supports_local_delivery, supports_external_carrier,
                       supports_pickup_point, pickup_point_summary,
                       local_delivery_fee_cop, carrier_fee_cop, status)
               │
               ├──▶ cart_items (buyer_id, product_id, quantity > 0, UQ(buyer_id, product_id))
               └──▶ orders (id, order_number UQ, buyer_id, producer_id,
                            delivery_address_snapshot JSONB, logistics_method ENUM,
                            status ENUM 'PENDING_PAYMENT'|'CONFIRMED'|'PREPARING'|'IN_TRANSIT'|'DELIVERED'|'CANCELLED',
                            carrier_name, tracking_number, pickup_instructions,
                            subtotal_cop, shipping_fee_cop, platform_fee_cop, total_cop,
                            confirmed_at, shipped_at, delivered_at)
                      ├── 1:N ──▶ order_items (order_id, product_id, snapshots, unit_price_cop, qty)
                      ├── 1:N ──▶ pse_transactions (order_id, provider, provider_ref UQ, bank_code,
                      │                             amount_cop, status, webhook_event_id UQ, signature_verified)
                      ├── 1:1 ──▶ escrow_ledger (order_id UQ, producer_id, gross_cop, fee_cop, net_cop,
                      │                          status ENUM 'HELD'|'RELEASED'|'PAID_OUT'|'REFUNDED',
                      │                          held_at, released_at, paid_out_at)
                      └── 1:1 ──▶ order_reviews (order_id UQ, buyer_id, producer_id,
                                                 rating SMALLINT 1..5, comment, created_at)
```

### 3.2 Critical ACID Transactions & Security Controls

1. **Signed PSE Webhook -> Atomic Stock Deduction + Escrow `HELD`**:
   - Verifies provider HMAC/SHA-256 signature using `crypto.timingSafeEqual`.
   - Executes inside a single PostgreSQL transaction: checks `webhook_event_id` idempotency, acquires row locks (`SELECT ... FOR UPDATE` ordered by `product_id` to prevent deadlocks), verifies `stock_quantity >= quantity` for every item, decrements stock atomically (auto-setting `OUT_OF_STOCK` when reaching `0`), updates `orders.status = 'CONFIRMED'`, and inserts `escrow_ledger` with `status = 'HELD'`.
2. **Delivery Confirmation -> Escrow `RELEASED`**:
   - Validates legal transition (`CONFIRMED -> PREPARING -> IN_TRANSIT -> DELIVERED`) and required `carrier_name` + `tracking_number` for `EXTERNAL_CARRIER`.
   - Atomically sets `orders.status = 'DELIVERED'`, `orders.delivered_at = NOW()`, and `escrow_ledger.status = 'RELEASED'`, unlocking `order_reviews` for the verified buyer.
3. **Defense-in-Depth Security**:
   - **Anti-IDOR**: Every query scopes by `eq(table.buyerId, req.user.id)` or `eq(table.producerId, req.user.id)`.
   - **Rate Limiting**: Tiered windows on `/api/auth/login`, `/api/auth/register`, `/api/auth/2fa/*`, and `/api/webhooks/pse`.
   - **Image Upload Hardening**: Strict server validation of `Content-Type`, file size limit (`<= 5MB`), and binary magic bytes (JPEG/PNG/WebP) prior to S3/R2 upload.

---

## 4. Proposed Project Folder Structure

### 4.1 Reference Architecture (Next.js App Router + Dedicated REST API)

```text
surco-directo/
├── DESIGN.md                           # Design system, RBAC screens, PostgreSQL schema
├── .env.example                        # Non-secret environment variable contract
├── apps/
│   ├── web/                            # Frontend — Next.js (App Router, TypeScript, Tailwind v4)
│   │   ├── public/
│   │   │   ├── icon.svg
│   │   │   ├── pwa-192x192.png
│   │   │   ├── pwa-512x512.png
│   │   │   ├── pwa-maskable-512x512.png
│   │   │   └── apple-touch-icon.png
│   │   └── src/
│   │       ├── app/
│   │       │   ├── layout.tsx          # Fonts, ThemeProvider, AuthProvider, Sonner Toaster
│   │       │   ├── globals.css         # Tailwind v4 + @custom-variant dark + DESIGN.md tokens
│   │       │   ├── manifest.ts         # Standalone PWA Web App Manifest
│   │       │   ├── (auth)/             # Unauthenticated routes
│   │       │   │   ├── login/page.tsx  # Login + 6-digit email 2FA OTP step
│   │       │   │   └── register/page.tsx # Immutable BUYER / PRODUCER registration
│   │       │   ├── (buyer)/            # BuyerGuard layout (403/redirect for PRODUCER)
│   │       │   │   ├── layout.tsx      # BuyerTopbar + BuyerBottomTabs
│   │       │   │   ├── market/
│   │       │   │   │   ├── page.tsx    # Agricultural catalog & filters
│   │       │   │   │   └── [id]/page.tsx # Lot PDP (Department + Municipality only)
│   │       │   │   ├── cart/page.tsx   # Producer-grouped cart
│   │       │   │   ├── checkout/page.tsx # PSE checkout + Escrow notice
│   │       │   │   ├── orders/page.tsx # 4-stage tracking + ratings history
│   │       │   │   └── addresses/page.tsx # Google Maps delivery address book
│   │       │   ├── (producer)/         # ProducerGuard layout (403/redirect for BUYER)
│   │       │   │   ├── layout.tsx      # ProducerSidebar + Topbar + BottomTabs
│   │       │   │   └── producer/
│   │       │   │       ├── overview/page.tsx     # Real KPIs & pending queue
│   │       │   │       ├── inventory/page.tsx    # Lot CRUD + S3/R2 uploads
│   │       │   │       ├── orders/page.tsx       # Dispatch & carrier tracking
│   │       │   │       └── settlements/page.tsx  # Escrow HELD/RELEASED ledger
│   │       │   └── (account)/
│   │       │       └── settings/page.tsx # Profile, 2FA, Theme, Payments/Payouts, PWA
│   │       ├── components/
│   │       │   ├── ui/                 # Button, Input, OTPInput, Card, BottomSheet, Drawer, Skeleton, EmptyState
│   │       │   ├── navigation/         # Topbar, BottomTabBar, RoleGuard, ProfileSettingsDrawer
│   │       │   ├── maps/               # GoogleMapsPinPicker (@vis.gl/react-google-maps)
│   │       │   ├── buyer/              # ProductCard, CartGroup, PseCheckoutForm, OrderTimeline, ReviewSheet
│   │       │   ├── producer/           # LotFormSheet, DispatchStatusSheet, EscrowLedgerTable
│   │       │   └── pwa/                # PWAInstallButton, OfflineIndicator
│   │       ├── hooks/                  # useAuth, useTheme, useBottomSheetGesture, usePWAInstall, useOnlineStatus
│   │       └── lib/                    # apiClient (in-memory JWT + cookie refresh), copFormatter, schemas
│   │
│   └── api/                            # Backend — Express REST API (TypeScript + PostgreSQL)
│       └── src/
│           ├── config/                 # env.ts (Zod), security.ts
│           ├── db/
│           │   ├── index.ts            # pg Pool (Object Method) + Drizzle ORM
│           │   ├── schema.ts           # PostgreSQL tables, enums, constraints
│           │   └── drizzle.config.ts   # Drizzle Kit migrations
│           ├── middleware/
│           │   ├── auth.ts             # Short-lived JWT verification
│           │   ├── rbac.ts             # requireRole('BUYER' | 'PRODUCER') -> 403
│           │   ├── rateLimit.ts        # Route-scoped rate limiting
│           │   ├── csrf.ts             # Origin/Host check on cookie refresh/mutations
│           │   └── validate.ts         # Strict Zod schema validation
│           ├── modules/
│           │   ├── auth/               # Register, Login, Refresh rotation, Logout, 2FA OTP
│           │   ├── account/            # Profile, avatar, theme preference, payout bank/wallet
│           │   ├── buyer/              # Catalog, Cart, Addresses, Orders, Reviews (Anti-IDOR)
│           │   ├── producer/           # Overview, Products, Dispatch transitions, Settlements (Anti-IDOR)
│           │   ├── checkout/           # Order creation, PSE init, Signed Webhook + ACID Escrow
│           │   └── uploads/            # MIME + magic-byte inspection -> Object Storage
│           ├── services/
│           │   ├── email.service.ts    # Resend / SMTP 2FA OTP delivery
│           │   ├── pse.service.ts      # Wompi PSE client + HMAC webhook verifier
│           │   ├── storage.service.ts  # S3 / Cloudflare R2 signed upload adapter
│           │   └── escrow.service.ts   # ACID stock deduction & HELD -> RELEASED engine
│           └── server.ts               # Express bootstrap & /api/* route mounting
```

### 4.2 Direct Mapping to the Current AI Studio Runtime

To run, test, and verify the live full-stack application in this workspace (React 19 + Vite + Express `server.ts` + Cloud SQL PostgreSQL with Drizzle ORM + Google Maps Platform + `vite-plugin-pwa`), every module maps cleanly with zero architectural drift:

| Architectural Layer | Workspace Location | Key Responsibility |
| :--- | :--- | :--- |
| **Express REST API + Vite Host** | `server.ts`, `src/server/*` | `/api/*` routes, JWT + HttpOnly refresh cookie, RBAC `403`, Anti-IDOR, Rate Limiting, Zod validation, PSE webhook + Escrow ACID engine, 2FA OTP email, MIME/magic-byte upload adapter. |
| **PostgreSQL (Cloud SQL + Drizzle)** | `src/db/schema.ts`, `src/db/index.ts`, `src/db/drizzle.config.ts` | `pg` Pool via Object Method (`SQL_*` env vars), full relational schema, ACID row-locked transactions. |
| **Design System & Primitives** | `src/index.css`, `src/components/ui/*` | `DESIGN.md` Light/Dark tokens (`@custom-variant dark`), accessible base components, drag-to-dismiss `BottomSheet`, `sonner` toasts. |
| **Role-Isolated Views & Shells** | `src/pages/auth/*`, `src/pages/buyer/*`, `src/pages/producer/*`, `src/pages/account/*` | `RoleGuard` isolation, mobile-native bottom tabs (`<= 15%` sticky cap), desktop sidebar/topbar, Topbar Profile & Settings Center. |
| **Google Maps & PWA** | `src/components/maps/*`, `src/components/pwa/*`, `vite.config.ts`, `public/*` | `@vis.gl/react-google-maps` + `AdvancedMarkerElement` pin selector, `vite-plugin-pwa` manifest & compliant icons (`192/512/maskable/apple-touch-icon`). |
| **Pure Domain Unit Tests** | `src/domain/*.test.ts` | Deterministic `node:test` suites verifying logistics state transitions, Escrow math, RBAC rules, OTP attempt/expiry windows, and MIME magic-byte checks. |
