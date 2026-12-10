# Dairy Desk 3-Tier Dairy Management System

A responsive React, Tailwind CSS, and Spring Boot dairy platform with strict role hierarchy, five branch locations, JSON persistence, server-issued bearer sessions, and read-only customer access.

## Project structure

- `frontend/` - React, TypeScript, and Vite application.
- `backend/` - Spring Boot REST API.
- `dummy-database/` - shared JSON seed and persistence files.

## Roles

### Main Admin
- Full access to branches, Sub-Admins, users, and daily entries.
- Can filter and view consolidated branch data.
- Admin login: `admin@dairy.com` / `admin123`

### Sub-Admin
Full branch CRUD for users and daily transactions. Sub-Admins are isolated to their assigned branch.

| Branch | Login | Password |
|---|---|---|
| Ankalkhop | `ankalkhop@dairy.com` | `sub123` |
| Vitthalnagar | `vitthalnagar@dairy.com` | `sub123` |
| Santgaon | `santgaon@dairy.com` | `sub123` |
| Malibag | `malibag@dairy.com` | `sub123` |
| Chopdiwadi | `chopdiwadi@dairy.com` | `sub123` |

### Customers / Users
Read-only access only. Customers can view their own profile, branch, daily report, and ledger.

| Branch | Login | Password |
|---|---|---|
| Ankalkhop | `user1@dairy.com`, `user2@dairy.com` | `user123` |
| Vitthalnagar | `user3@dairy.com`, `user4@dairy.com` | `user123` |
| Santgaon | `user5@dairy.com`, `user6@dairy.com` | `user123` |
| Malibag | `user7@dairy.com`, `user8@dairy.com` | `user123` |
| Chopdiwadi | `user9@dairy.com`, `user10@dairy.com` | `user123` |

## Run frontend

Requirements: Node.js 18+ and npm.

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`.

## Build frontend

```powershell
cd frontend
npm run build
npm run preview
```

Tailwind CSS is enabled through `@tailwindcss/vite`.

## Run Spring Boot backend

Requirements: JDK 17 and Maven.

```powershell
cd backend
mvn spring-boot:run
```

The API runs on `http://localhost:8080`.

To use the Spring API from the frontend, copy `frontend/.env.example` to `frontend/.env` and set `VITE_API_URL=http://localhost:8080` there. If it is unset, the frontend uses its isolated browser-local demo store.

After login, send the server-issued token on API calls:

```http
Authorization: Bearer <token>
```

Role and branch identity are loaded from the server-side token session. Client-supplied role, branch, or user ID headers are not used for authorization. Tokens expire after 12 hours and are invalidated on logout.

The JSON credentials are seeded demo credentials and currently stored as plain text for local testing. Do not deploy this demo database as-is; production authentication should store BCrypt/Argon2 password hashes and use HTTPS with a persistent session/token store.

## API endpoints

- `POST /api/auth/login`
- `GET /api/auth/me`
- `POST /api/auth/logout`
- `/api/branches`
- `/api/sub-admins`
- `/api/users`
- `/api/entries`

Each collection supports the relevant `GET`, `POST`, `PUT /{id}`, and `DELETE /{id}` operations. Spring MVC authentication interception rejects missing/expired tokens. Server-side checks enforce Admin, branch-scoped Sub-Admin, and read-only User access.

## JSON database

Shared sample and persistence data is stored in the repository-root `dummy-database/` folder:
- `branches.json`
- `users.json`
- `farmers.json`
- `entries.json`
- `milk.json`
- `products.json`
- `transactions.json`

The frontend demo store persists in browser localStorage when `VITE_API_URL` is unset. When configured, branch, user, Sub-Admin, and daily-entry operations use the Spring API, which persists updates to these JSON files.

## Branches

1. Ankalkhop
2. Vitthalnagar
3. Santgaon
4. Malibag
5. Chopdiwadi

## Transaction types

- `MILK_SUPPLIED`: Morning or Evening supplier entries
- `MILK_PURCHASED`: Morning or Evening buyer entries
- `CATTLE_FEED_BAG`: Cattle feed bag purchases

## UI features

- Three-tier login and role routing
- Protected role-prefixed URLs (`/admin/...`, `/sub-admin/...`, `/user/...`)
- Role-selector login tabs and demo credential fill helper
- Branch-isolated Sub-Admin dashboard
- Read-only customer dashboard and ledger
- User and daily transaction CRUD
- Branch CRUD
- Milk, feed, Fat/SNF, quantity, rate, and amount fields
- Light/dark mode
- Responsive Tailwind and custom CSS interface

## Scripts

```powershell
cd frontend
npm run dev
npm run build
npm run lint
npm run preview
```
