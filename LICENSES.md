# Product licenses and PC activation

## Setup

1. Configure the backend environment with `DATABASE_URL`, a long random `JWT_SECRET`, `EMAIL_USER`, `EMAIL_PASSWORD`, `LENCO_BASE_URL`, `LENCO_PUBLIC_KEY`, `LENCO_API_TOKEN`, and `LENCO_CURRENCY` (default `ZMW`). The Lenco private token must remain backend-only.
2. From `backend`, install dependencies if needed, then run `npm run prisma:generate`. Ensure the PostgreSQL database matches `prisma/schema.prisma` (run the project's Prisma migration workflow if its schema has not been applied).
3. Start the API and frontend. New registrations are customers. Assign `SUPERUSER` directly in the database to the intended administrator; after verification, that account can access the admin panel. Customers use Lenco checkout for purchases and renewals.

New registrations are customers. Do not expose administrator credentials or the JWT secret.

## Sale and license lifecycle

- Customers sign in and purchase or renew through Lenco Inline Checkout.
- The backend creates a pending sale, and confirms it only after checking the payment reference with Lenco's private API. The browser success callback by itself is not treated as proof of payment.
- Successful confirmation records the sale as paid, generates a unique key (or extends the existing key on renewal), emails the customer, and makes the key visible in **My licenses**.
- The license status is computed as active, expired, or revoked. Renewal extends from the later of the current expiry or now by the product's configured duration.
- The product's PC limit is enforced during activation. Customers can review and deactivate registered PCs in their account.

## Licensed app integration

The app installer/runtime must call `POST /api/licenses/activate` with JSON containing `key` and a stable, app-generated `deviceId`. Persist the same device ID for that installation and send it again for subsequent checks. A successful response has `valid: true`; expired, revoked, unknown, and over-limit keys return a non-success response with a `status` and message. Never ship a server secret in the client. This repository does not contain the desktop/mobile app, so that client-side check still needs to be added to each product.

Example request body: `{ "key": "APP-...", "deviceId": "stable-installation-id" }`.

## API overview

- `GET /api/licenses/apps` — list active products.
- `POST /api/licenses/apps` — administrator: create a product (`price` in minor currency units, ISO 4217 currency, duration in days, maximum PCs).
- `GET /api/licenses/mine` — authenticated customer: retrieve their licenses and activations.
- `POST /api/licenses/validate` — check a key and whether a stable device ID can use it without registering/activating that device; send `{ "key": "APP-...", "appSlug": "your-app-slug", "deviceId": "stable-installation-id" }`. A valid response includes `expiresAt`, `maxDevices`, `activeDevices`, and `deviceAlreadyActivated`. If the device limit is reached, it returns `valid: false`, `status: "DEVICE_LIMIT_REACHED"`, and the expiry/device-limit details.
- `POST /api/payment/lenco/initiate-license-payment` — authenticated customer: create pending sale and return the public checkout configuration.
- `POST /api/payment/lenco/renew-license-payment` — authenticated customer: start renewal for an owned license; send `{ "keyId": 123 }`. The existing expiry is extended only after Lenco confirms payment.
- `POST /api/payment/lenco/confirm-license-payment` — authenticated customer: verify the purchase with Lenco, then fulfill it.
- `POST /api/licenses/activate` — app runtime: verify and activate a license on a PC.
- `DELETE /api/licenses/activations/:activationId` — authenticated license owner: deactivate a PC.
