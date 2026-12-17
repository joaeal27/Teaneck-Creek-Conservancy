This will be the github for our 2026-27 Capstone project, Teaneck Creek Conservancy

Technologies used in our project:

This project will largely take the form of an android and ios app combining multiple databases. React Native + Expo + TypeScript --> Map Libre --> OpenStreetMap + GeoJSON --> 
Turf.js --> PostgreSQL --> Extension of PostGIS --> Prisma --> Node.js + Express --> OAuth2.0/OpenID Connect --> Google --> Supabase Storage --> SQLite -->

## Local Supabase and OrbStack

OrbStack runs the local Supabase containers. The Supabase stack provides PostgreSQL and a private `trail-photos` Storage bucket; the app's Express API uses Prisma to access PostgreSQL. The sample Prisma schema creates a `Trail` table with `name` and optional `description` fields. Replace or extend these placeholder fields to match the project database.

1. Make sure OrbStack is running and Docker uses its context (`docker context show` should print `orbstack`).
2. From the project root, run `supabase start`, then `supabase migration up` to create the private `trail-photos` bucket. Open Supabase Studio at `http://127.0.0.1:54323`.
3. Copy `backend/.env.example` to `backend/.env` if needed. Set `DATABASE_URL` to `postgresql://postgres:postgres@127.0.0.1:54322/postgres?schema=public`. If `backend/.env` already exists, update only `DATABASE_URL` and keep your Firebase credentials. Do not commit credentials.
4. From `backend/`, run `npm install`, `npm run db:generate`, and `npm run db:migrate:deploy` to create the trails, feedback, and public map-pin tables in Supabase PostgreSQL.
5. Start the API with `npm run dev`.
6. In the project root, copy `.env.example` to `.env`. For the iOS Simulator, set `EXPO_PUBLIC_API_URL=http://localhost:3000`; for the Android Emulator, use `http://10.0.2.2:3000`; use your computer's LAN IP when testing on a physical phone.
7. Restart Expo with `npx expo start --dev-client`.

Trail photo uploads use Supabase Storage's S3-compatible API. Set `SUPABASE_S3_ENDPOINT`, `SUPABASE_S3_REGION`, `SUPABASE_S3_ACCESS_KEY_ID`, and `SUPABASE_S3_SECRET_ACCESS_KEY` in `backend/.env`; set `SUPABASE_S3_BUCKET` if the bucket is not `trail-photos`. For local Supabase, use `http://127.0.0.1:54321/storage/v1/s3`, region `local`, access key ID `stub`, and the local `ANON_KEY` as the secret access key. Set `SUPABASE_S3_SESSION_TOKEN` to a server-side JWT with Storage write access (the local service-role key works for local development). For hosted Supabase, use the endpoint, region, and S3 credentials from the project's Storage S3 settings; omit the session token when using generated S3 access keys. Keep all storage credentials backend-only. Photos remain private and the API returns short-lived S3-presigned URLs.

MapLibre React Native is installed for map views. After changing native dependencies, rebuild the development client:

- iOS: `npx expo run:ios`
- Android: `npx expo run:android`

The map focuses on the approximately 46-acre Teaneck Creek section of Overpeck County Park. It uses a muted hiking-map style that emphasizes woodland, water, and walking trails; the area outside the approximate park boundary is masked to remove surrounding street context. The map shows red, blue, green, and seasonal trails and named sites from the [official 2025 TCC trail map](https://www.teaneckcreek.org/s/spanish-english-trail-map-2025.png), with the [Teaneck Creek Park Habitat Restoration ArcGIS map](https://www.arcgis.com/home/item.html?id=88d3f53784154d009b15bc4e62202b2d) as an additional reference for site names. The park outline, trail traces, and site-marker positions are approximate traces from published maps, not surveyed or authoritative GIS geometry. Base map data is provided through OpenFreeMap with OpenStreetMap attribution enabled. The Turf.js length shown for the Red Trail is approximate, not an official trail distance. For navigation and current conditions, follow posted signs and the [official map and directions](https://www.teaneckcreek.org/maps-and-directions). Map pins are limited to the approximate park outline; existing pins outside it are hidden.

To use the base vector map without a connection, open the Map tab while online and tap **Download offline map**. Keep the app open until it reports **Offline map ready**; the pack covers the park area at zoom levels 15–18 and is stored on the device. The map screen's park boundary, trails, and markers are bundled with the app, but base-map tiles and label glyphs are fetched remotely until downloaded. Offline map downloads use OpenFreeMap's hosted Liberty style to cache the same vector-tile and glyph resources used by the app's custom hiking style.

Use **Satellite view** on the map to toggle Esri World Imagery on or off; trail overlays and site markers remain visible. Satellite imagery requires an internet connection and is not included in the offline vector-map download. Esri imagery attribution is shown in the map attribution control.
The park's 46-acre size and restoration context are described by [Bergen County](https://bergencountynj.gov/bergen-county-department-of-parks/capital-improvement-projects/teaneck-creek-restoration/). Prisma is already integrated in `backend/` and manages the PostgreSQL trail records; the map length example does not change or save trail data.
The **Data** tab is shown only to the configured admin email and includes an illustrative scatter plot of sample plant heights over seven days; these measurements are demonstration data, not field observations. Its client-side visibility is not an authorization mechanism.
The **AI Guide** page includes a mock chat with a sample greeting. Sending a message adds it to the on-screen conversation only; no AI service is connected and no messages are saved.

Feedback submitted in the app is saved by the API to the PostgreSQL `Feedback` table. To review submissions locally, run `cd backend && npm run db:studio` and open the Prisma Studio URL; for hosted Supabase, use that project's Studio Table Editor. Apply the new migration with `cd backend && npm run db:migrate:deploy` after setting `DATABASE_URL`.

Map pins default to private and are stored only in the app's on-device SQLite database. Choosing **Public** publishes the pin's title, description, coordinates, and optional photo to the PostgreSQL `PublicMapPin` table; these pins are visible to everyone. Private pins can have their title, description, and photo edited on-device. The device that published a public pin can edit its title, description, and photo, make it private again, or remove it for everyone. Public pin records can be reviewed in Prisma Studio or the Supabase Table Editor.

Use `supabase status` to see the local service URLs and keys. Keep service-role keys on the backend; never put them in Expo `EXPO_PUBLIC_*` variables. The signed-in trail form reads and writes trail records through the API; adding a photo additionally requires the private Storage bucket and S3 credentials.
If you run `supabase db reset`, re-run `cd backend && npm run db:migrate:deploy` to restore the Prisma-managed trail table.

The app opens to a Firebase email/password login page with account creation, password reset, and a **Continue as guest** option. Password reset sends an email to the address entered on the login screen. Sign-in state is kept in AsyncStorage. Copy the root `.env.example` to `.env` to configure the Firebase project; Expo exposes `EXPO_PUBLIC_*` values in the app bundle, so they are public client configuration, not secrets. Enable Email/Password in Firebase Console > Authentication. The backend still requires a valid Firebase ID token for trail writes and needs its own Firebase Admin credentials in `backend/.env`; never put a service-account key in the app or an `EXPO_PUBLIC_*` variable. The provided measurement ID is included in the config, but Firebase Analytics is not initialized in this React Native app.

The admin-only user directory lists Firebase Authentication accounts and filters them as **All**, **Admins**, or **Visitors**. Configure comma-separated `ADMIN_USER_EMAILS` and/or `ADMIN_USER_UIDS` in `backend/.env`; every other account is a visitor. Email-matched admins must have verified email addresses. The user directory requires the backend Firebase Admin SDK service-account credentials configured through `GOOGLE_APPLICATION_CREDENTIALS`.

The home page also includes a display-only **Admin checker** using the comma-separated `EXPO_PUBLIC_ADMIN_USER_EMAILS` value in the root `.env`. This email allowlist is included in the public app bundle and is not an authorization mechanism. A matching signed-in email displays **Admin**; all other signed-in accounts display **Visitor**. Never use this client-side check to secure admin operations.

For a Firebase-free simulator preview, leave the Firebase variables in `.env` empty and choose **Continue as guest** on the login page. The home screen includes a bundled forest photo credited to Unsplash. The app also shows the map, a read-only PostgreSQL showcase, and a local SQLite demo. Open the SQLite showcase and tap **Write sample trail to SQLite** to insert a sample trail into the on-device database; each SQLite row has a **Remove** action with a confirmation prompt. Account sign-in and server-side trail creation are unavailable without Firebase configuration. Only publish trail names and descriptions that are intended to be public. For a database that already has tables, update `backend/prisma/schema.prisma` to match them before running a migration.

Trail detail photo credits: [Forest path through a deciduous forest in spring, Finland](https://commons.wikimedia.org/wiki/File:Forest_path_through_a_deciduous_forest_in_spring,_Finland.jpg) by Sanzzu and [Nakaikemi Wetland (boardwalk)](https://commons.wikimedia.org/wiki/File:Nakaikemi_Wetland_(boardwalk).jpg) by Alpsdake are licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
