# Developer guide: integrate your app with the license API

This guide is for developers whose software is sold through this licensing system. Your app should call the license API over HTTPS to check a customer's key and register each installation against the key's allowed device count.

## The two endpoints

Set `API_BASE_URL` to the backend's public origin, for example `https://licenses.example.com`. Do not include `/api` at the end.

| Purpose | Method and path | Authentication |
| --- | --- | --- |
| Check the key, expiry, and whether this device can use a slot without registering it | `POST /api/licenses/validate` | None |
| Validate and register this device as an activation | `POST /api/licenses/activate` | None |

Both endpoints require a JSON request body and `Content-Type: application/json`. They are public app-integration endpoints: do not send a user's account token or any server secret.

## 1. Pre-install check: validate without registering

Call this endpoint before proceeding with installation or enabling the app. It checks the key, app slug, expiration, and device limit. This is a read-only check; it does **not** register the device.

**Request**

`POST {API_BASE_URL}/api/licenses/validate`

```json
{
  "key": "APP-123456-789ABC-DEF012-345678-9ABCDE-F01234",
  "appSlug": "your-app-slug",
  "deviceId": "stable-installation-id"
}
```

- `key`: license key issued to the customer.
- `appSlug`: the exact slug assigned to your product in the licensing system.
- `deviceId`: stable, app-generated ID for this installation, up to 200 characters. Generate it once and persist it; use the same value for validation and activation on that installation. Avoid sending raw hardware identifiers.

**Valid key and device allowed (HTTP 200)**

```json
{
  "valid": true,
  "status": "ACTIVE",
  "appName": "Your App",
  "appSlug": "your-app-slug",
  "expiresAt": "2027-12-17T12:00:00.000Z",
  "maxDevices": 3,
  "activeDevices": 1,
  "deviceAlreadyActivated": false,
  "activationAllowed": true
}
```

Treat `valid: true` and `activationAllowed: true` as permission to continue. `expiresAt` is an ISO 8601 timestamp; display it in the user's local timezone if needed. If `deviceAlreadyActivated` is true, this device was already registered.

**Device limit reached (HTTP 409)**

```json
{
  "valid": false,
  "status": "DEVICE_LIMIT_REACHED",
  "expiresAt": "2027-12-17T12:00:00.000Z",
  "maxDevices": 3,
  "activeDevices": 3,
  "message": "This license has reached its maximum number of devices"
}
```

Do not proceed as licensed when `valid` is false. Other validation failures include:

| HTTP | `status` | Meaning |
| --- | --- | --- |
| 400 | — | Missing/invalid request fields |
| 403 | `APP_MISMATCH` | Key belongs to a different app slug |
| 403 | `REVOKED` | License was revoked |
| 403 | `EXPIRED` | License has expired; response includes `expiresAt` |
| 404 | `INVALID` | Key was not found |
| 500 | — | Server could not complete the check; fail closed and allow retry |

## 2. Register the installation: activate

After the pre-install check passes (or when the app first launches), call activation using the same key, app slug, and device ID. This endpoint checks the license again and creates an activation record if this device is not already registered. It is safe to call again for the same device ID.

**Request**

`POST {API_BASE_URL}/api/licenses/activate`

```json
{
  "key": "APP-123456-789ABC-DEF012-345678-9ABCDE-F01234",
  "appName": "Your App",
  "appSlug": "your-app-slug",
  "deviceId": "stable-installation-id"
}
```

`appName` must match the product name (case and repeated whitespace are normalized); `appSlug` must match exactly.

**Activated successfully (HTTP 200)**

```json
{
  "valid": true,
  "status": "ACTIVE",
  "app": "Your App",
  "appName": "Your App",
  "appSlug": "your-app-slug",
  "expiresAt": "2027-12-17T12:00:00.000Z",
  "maxDevices": 3
}
```

If activation fails, check `valid`, `status`, and `message`. It can return `INVALID`, `APP_MISMATCH`, `REVOKED`, `EXPIRED`, or `DEVICE_LIMIT_REACHED`. A `RETRY` status means another activation was processed concurrently; retry the request.

## Recommended installation flow

1. Generate or load the installation's persisted `deviceId`.
2. Ask the customer for their license key if it has not already been saved securely.
3. Call `/api/licenses/validate` before installation proceeds. Stop and show the returned reason if `valid` is not true.
4. Call `/api/licenses/activate` after the validation succeeds (for example, once installation completes or on first launch). Proceed only if it returns HTTP 200 and `valid: true`.
5. Store the key and device ID securely. Re-check the key with the server periodically and before granting access to protected features. Do not rely on a locally editable expiry date or cached response as the permanent authority.
6. If the device limit is reached, ask the customer to deactivate an old device through their account, then retry validation and activation.

## Important security notes

- Use HTTPS in production.
- Never embed backend database credentials, payment secrets, JWT secrets, or Lenco private tokens in the app.
- A client-side validation result can be tampered with by a determined user. For high-value operations, verify license status on a server you control rather than trusting only local app code.
- `/api/licenses/validate` returns the number of registered devices, not their device IDs. Device IDs are private installation identifiers.
- Do not interpret network errors or server errors as a valid license; fail closed and let the user retry.
