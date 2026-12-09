# 🪔 Bramarambika Home Foods — Enterprise Backend API

A high-performance, modular, layered REST API built with Node.js, Express, Supabase (PostgreSQL), and Shiprocket courier integration. Designed with enterprise clean architecture patterns for high maintainability, testability, and zero-cost cloud deployment.

---

## 🏛️ High-Level Architecture

The backend follows a **Decoupled Layered Architecture (Controller-Service-Repository Pattern)**:

```
backend/
├── .env                  # Local secret configuration
├── .env.example          # Environment variable template
├── Dockerfile            # Container deployment manifest
├── package.json          # Node dependencies & scripts
├── server.js             # HTTP server entrypoint & graceful shutdown handlers
└── src/
    ├── app.js            # Express app setup, CORS, JSON parser & error pipeline
    ├── config/           # Infrastructure & external service configs
    │   ├── env.js        # Strongly-typed environment variables
    │   ├── supabase.js   # Supabase client singleton & connection healthcheck
    │   └── shiprocket.js # Shiprocket client & baseURL setup
    ├── constants/        # Centralized system constants & enums
    │   ├── httpStatus.js # Standard HTTP status codes
    │   └── orderStatus.js# Order & payment status lifecycle enums
    ├── controllers/      # HTTP request & response handlers
    │   ├── auth.controller.js
    │   ├── health.controller.js
    │   ├── orders.controller.js
    │   └── shiprocket.controller.js
    ├── middlewares/      # Express pipeline interceptors
    │   ├── auth.middleware.js     # JWT Bearer verification & role guards
    │   ├── error.middleware.js    # Operational & uncaught error standardizer
    │   ├── logger.middleware.js   # HTTP access logging (Morgan)
    │   └── validate.middleware.js # Request payload validation
    ├── routes/           # REST endpoint definitions & middleware attachments
    │   ├── auth.routes.js
    │   ├── health.routes.js
    │   ├── orders.routes.js
    │   ├── shiprocket.routes.js
    │   └── index.js      # Aggregated API router (/api/...)
    ├── services/         # Core business logic & database/API operations
    │   ├── auth.service.js       # Admin authentication & JWT token generation
    │   ├── orders.service.js     # Supabase CRUD & analytics aggregation
    │   └── shiprocket.service.js # Courier serviceability, rates, order push & tracking
    └── utils/            # Shared primitives & helpers
        ├── ApiError.js     # Operational error class with status codes
        ├── ApiResponse.js  # Uniform JSON response envelope
        └── asyncHandler.js # Async wrapper removing try/catch boilerplate
```

---

## 🚀 Key Features

1. **Decoupled Architecture**: Routes only route, Controllers only parse HTTP, Services handle all business logic and external integrations.
2. **Admin Authentication**: Secure JWT token generation with role checking. Supports primary kitchen owner credentials (configured in `.env`).
3. **Supabase PostgreSQL Integration**: Orders are acknowledged after PostgreSQL stores them.
4. **Shiprocket Logistics Engine**: Live courier serviceability checks, automated domestic shipping rate calculations (Delhivery, BlueDart, DTDC), parcel booking, and AWB tracking.
5. **Zero-Cost Deployment**: Runs 100% free on **Render**, **Railway**, **Fly.io**, or **Vercel**.
6. **Docker Ready**: Production-optimized, multi-stage Alpine container with non-root security.

---

## 📡 REST API Reference

All responses adhere to the standard envelope:
```json
{
  "statusCode": 200,
  "data": { ... },
  "message": "Descriptive message",
  "success": true,
  "timestamp": "2026-10-17T03:04:20.696Z"
}
```

### 1. Health & Readiness Probe
- **`GET /api/health`**
  - **Access**: Public
  - Returns system uptime, memory usage, environment, and Supabase connection status.

### 2. Admin Authentication
- **`POST /api/auth/login`**
  - **Access**: Public
  - **Body**: `{ "email": "admin@yourkitchen.com", "password": "your_password" }`
  - Returns signed JWT token and user profile.
- **`GET /api/auth/me`**
  - **Access**: Admin Bearer Token
  - Validates and returns active session details.

### 3. Orders Management
- **`POST /api/orders`**
  - **Access**: Public (Checkout)
  - **Body**: `{ "customer_name": "...", "phone": "...", "address": "...", "pincode": "...", "items": [...], "grand_total": 499 }`
- **`GET /api/orders`**
  - **Access**: Admin Bearer Token
  - **Query Params**: `status`, `search`, `limit`, `offset`
- **`GET /api/orders/stats`**
  - **Access**: Admin Bearer Token
  - Returns KPI metrics (total orders, revenue, status breakdown).
- **`PATCH /api/orders/:id`**
  - **Access**: Admin Bearer Token
  - **Body**: `{ "status": "Dispatched", "courier_name": "Delhivery", "tracking_number": "AWB12345" }`

### 4. Shiprocket Shipping
- **`GET /api/shipping/serviceability/:pincode`**
  - **Access**: Public
  - Returns available couriers (Delhivery, BlueDart, DTDC), delivery days, and estimated cost.
- **`POST /api/shipping/shipment`**
  - **Access**: Admin Bearer Token
  - Books parcel pickup with Shiprocket and returns AWB number.
- **`GET /api/shipping/track/:awbCode`**
  - **Access**: Public
  - Returns current shipment journey and delivery status.

---

## 🛠️ Local Development

```bash
# 1. Navigate to backend directory
cd backend

# 2. Install dependencies
npm install

# 3. Create and populate .env
cp .env.example .env

# 4. Start backend in watch/development mode
npm run dev
# Server will start on http://localhost:5000
```

---

## ☁️ 100% Free Cloud Deployment Guide

### Option 1: Render.com (Recommended — 100% Free)
1. Push this repository to GitHub.
2. Sign in to [Render.com](https://render.com) (Free tier includes 750 free hours/month).
3. Click **New +** -> **Web Service**.
4. Select your repository.
5. Set the following fields:
   - **Root Directory**: `backend`
   - **Environment**: `Node`
   - **Build Command**: `npm install`
   - **Start Command**: `node server.js`
6. Add the environment variables from your `.env`:
   - `PORT`: `5000`
   - `NODE_ENV`: `production`
   - `ADMIN_EMAIL`: `admin@yourkitchen.com`
   - `ADMIN_PASSWORD`: `your_secure_password`
   - `HEX_SECRET_KEY`: `your_64_character_hex_secret_key`
   - `SUPABASE_URL`: `https://your-project-id.supabase.co`
   - `SUPABASE_SERVICE_ROLE_KEY`: `your_server_only_service_key`
7. Click **Deploy Web Service**! Render will provide your free HTTPS backend URL (e.g., `https://bramarambika-api.onrender.com`).

---

## 🗄️ Supabase PostgreSQL Setup

Apply `schema.sql` in the project SQL editor before deploying. It preserves existing orders, removes the old public policies and restricts database operations to the backend. Configure SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY only on the server. Run `npm run seed` in backend to add missing catalogue products.

Before restarting a legacy service, export and reconcile any orders or catalogue edits stored only in its local JSON database. Keep that export private. Rotate the admin password and signing secret in Render, set CORS_ORIGIN to the exact storefront and admin origins, and set NODE_ENV to production. Monitor /api/health/ready for database availability.

Run the HTTP regression suite against a disposable local API seeded with default products. Set KITCHEN_TEST_API to its loopback URL including /api, and set KITCHEN_TEST_EMAIL and KITCHEN_TEST_PASSWORD to its test owner credentials. From backend, run `node --test test/checkout.integration.test.js`.

## Prepaid checkout and kitchen WhatsApp alerts

Apply `schema.sql` followed by `payments.sql` to the chosen Supabase project. Checkout keeps the existing manual flow until the server has the provider variables in `.env.example` and `PREPAID_CHECKOUT=true`. Store credentials only on the API host.

1. Start with Razorpay Test Mode and automatic payment capture. Subscribe the HTTPS endpoint `/api/webhooks/razorpay` to `payment.captured`, `order.paid` and `refund.processed`. Set the webhook signing secret independently of the API secret.
2. Configure a Meta test sender and a verified, opted-in kitchen recipient. Set `KITCHEN_WHATSAPP_TO` to the staff number with country code, digits only. Set the supported Graph version and template language from your Meta account. Subscribe the WhatsApp Business Account's messages webhook to `/api/webhooks/whatsapp` with the verify token and app secret.
3. Submit a kitchen order template with seven positional body parameters in order: order reference, items and quantities, paid amount in INR, customer name, customer phone, address including PIN, and kitchen notes. Use the exact approved template name and language. All dispatches use the configured kitchen number.
4. Test payment, cancellation, browser refresh, payment reconciliation, an unavailable recipient, and a full refund in a separate test environment. Confirm a paid order appears in admin and the staff handset receives the details. The API polls Supabase for queued alerts while running. Use an always-on instance for time-sensitive dispatch.
5. Activate live credentials after merchant approval and test delivery. Turning the flag off pauses new prepaid checkouts. Keep provider secrets and webhook subscriptions active for in-flight orders and refunds.

The integration suite uses simulated provider responses with a disposable seeded local database. Set `KITCHEN_TEST_DB` to its loopback Supabase URL and `KITCHEN_TEST_DB_KEY` to the disposable server key, then run `node --test test/payments.integration.test.js`. Never use a production database for that suite.
