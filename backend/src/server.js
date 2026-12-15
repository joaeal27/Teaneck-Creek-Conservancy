import 'dotenv/config';
import { applicationDefault, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { PrismaClient } from '@prisma/client';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import express from 'express';
import { randomUUID } from 'node:crypto';

if (!process.env.DATABASE_URL) {
  throw new Error('Missing required environment variable: DATABASE_URL');
}

const firebaseAuth = process.env.GOOGLE_APPLICATION_CREDENTIALS
  ? getAuth(
      getApps()[0] ??
        initializeApp({
          credential: applicationDefault(),
        }),
    )
  : null;
const adminUserEmails = new Set(
  (process.env.ADMIN_USER_EMAILS ?? '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean),
);
const adminUserUids = new Set(
  (process.env.ADMIN_USER_UIDS ?? '')
    .split(',')
    .map((uid) => uid.trim())
    .filter(Boolean),
);
const prisma = new PrismaClient();
const storageBucket = process.env.SUPABASE_S3_BUCKET ?? 'trail-photos';
const s3 =
  process.env.SUPABASE_S3_ENDPOINT &&
  process.env.SUPABASE_S3_REGION &&
  process.env.SUPABASE_S3_ACCESS_KEY_ID &&
  process.env.SUPABASE_S3_SECRET_ACCESS_KEY
    ? new S3Client({
        endpoint: process.env.SUPABASE_S3_ENDPOINT,
        region: process.env.SUPABASE_S3_REGION,
        forcePathStyle: true,
        credentials: {
          accessKeyId: process.env.SUPABASE_S3_ACCESS_KEY_ID,
          secretAccessKey: process.env.SUPABASE_S3_SECRET_ACCESS_KEY,
          ...(process.env.SUPABASE_S3_SESSION_TOKEN
            ? { sessionToken: process.env.SUPABASE_S3_SESSION_TOKEN }
            : {}),
        },
      })
    : null;
const app = express();

app.use(express.json({ limit: '16mb' }));

app.get('/health', (_request, response) => {
  response.json({ status: 'ok' });
});

app.post('/api/feedback', async (request, response) => {
  const { message } = request.body ?? {};

  if (typeof message !== 'string' || message.trim().length === 0 || message.trim().length > 5000) {
    response.status(400).json({ error: 'Feedback must be between 1 and 5000 characters.' });
    return;
  }

  try {
    const feedback = await prisma.feedback.create({
      data: { message: message.trim() },
      select: { id: true, createdAt: true },
    });
    response.status(201).json({ feedback });
  } catch (error) {
    console.error('Failed to save feedback:', error);
    response.status(500).json({ error: 'Unable to save feedback.' });
  }
});

app.get('/api/map-pins', async (_request, response) => {
  try {
    const mapPins = await prisma.publicMapPin.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        title: true,
        description: true,
        photoMime: true,
        photoBase64: true,
        longitude: true,
        latitude: true,
        createdAt: true,
      },
    });
    response.json({ mapPins });
  } catch (error) {
    console.error('Failed to load public map pins:', error);
    response.status(500).json({ error: 'Unable to load public map pins.' });
  }
});

app.post('/api/map-pins', async (request, response) => {
  const { title, description, photoMime, photoBase64, longitude, latitude } =
    request.body ?? {};

  if (typeof title !== 'string' || title.trim().length === 0 || title.trim().length > 120) {
    response.status(400).json({ error: 'Pin title must be between 1 and 120 characters.' });
    return;
  }
  if (
    typeof description !== 'string' ||
    description.trim().length === 0 ||
    description.trim().length > 2000
  ) {
    response.status(400).json({ error: 'Pin description must be between 1 and 2000 characters.' });
    return;
  }
  if (
    !Number.isFinite(longitude) ||
    longitude < -180 ||
    longitude > 180 ||
    !Number.isFinite(latitude) ||
    latitude < -90 ||
    latitude > 90
  ) {
    response.status(400).json({ error: 'Pin location must contain valid coordinates.' });
    return;
  }

  const hasPhoto = photoMime != null || photoBase64 != null;
  if (
    hasPhoto &&
    (typeof photoBase64 !== 'string' ||
      !['image/jpeg', 'image/png', 'image/webp'].includes(photoMime))
  ) {
    response.status(400).json({ error: 'Photo must be a JPEG, PNG, or WebP image.' });
    return;
  }
  if (hasPhoto) {
    const imageBuffer = Buffer.from(photoBase64, 'base64');
    if (imageBuffer.length === 0 || imageBuffer.length > 10 * 1024 * 1024) {
      response.status(400).json({ error: 'Photo must be no larger than 10 MB.' });
      return;
    }
  }

  try {
    const ownerToken = randomUUID();
    const mapPin = await prisma.publicMapPin.create({
      data: {
        ownerToken,
        title: title.trim(),
        description: description.trim(),
        photoMime: hasPhoto ? photoMime : null,
        photoBase64: hasPhoto ? photoBase64 : null,
        longitude,
        latitude,
      },
      select: {
        id: true,
        title: true,
        description: true,
        photoMime: true,
        photoBase64: true,
        longitude: true,
        latitude: true,
        createdAt: true,
      },
    });
    response.status(201).json({ mapPin, ownerToken });
  } catch (error) {
    console.error('Failed to create public map pin:', error);
    response.status(500).json({ error: 'Unable to publish map pin.' });
  }
});

app.patch('/api/map-pins/:id', async (request, response) => {
  const body = request.body ?? {};
  const { ownerToken, title, description, photoMime, photoBase64 } = body;
  if (typeof ownerToken !== 'string') {
    response
      .status(403)
      .json({ error: 'Only the device that published this pin can change it.' });
    return;
  }
  if (
    typeof title !== 'string' ||
    title.trim().length === 0 ||
    title.trim().length > 120
  ) {
    response.status(400).json({ error: 'Pin title must be between 1 and 120 characters.' });
    return;
  }
  if (
    typeof description !== 'string' ||
    description.trim().length === 0 ||
    description.trim().length > 2000
  ) {
    response
      .status(400)
      .json({ error: 'Pin description must be between 1 and 2000 characters.' });
    return;
  }

  const updateData = {
    title: title.trim(),
    description: description.trim(),
  };
  const photoFieldsProvided =
    Object.prototype.hasOwnProperty.call(body, 'photoMime') ||
    Object.prototype.hasOwnProperty.call(body, 'photoBase64');
  if (photoFieldsProvided) {
    const removingPhoto = photoMime === null && photoBase64 === null;
    if (!removingPhoto) {
      if (
        typeof photoBase64 !== 'string' ||
        !['image/jpeg', 'image/png', 'image/webp'].includes(photoMime)
      ) {
        response.status(400).json({ error: 'Photo must be a JPEG, PNG, or WebP image.' });
        return;
      }
      const imageBuffer = Buffer.from(photoBase64, 'base64');
      if (imageBuffer.length === 0 || imageBuffer.length > 10 * 1024 * 1024) {
        response.status(400).json({ error: 'Photo must be no larger than 10 MB.' });
        return;
      }
      updateData.photoMime = photoMime;
      updateData.photoBase64 = photoBase64;
    } else {
      updateData.photoMime = null;
      updateData.photoBase64 = null;
    }
  }

  try {
    const existingPin = await prisma.publicMapPin.findUnique({
      where: { id: request.params.id },
      select: { ownerToken: true },
    });
    if (!existingPin || existingPin.ownerToken !== ownerToken) {
      response
        .status(403)
        .json({ error: 'Only the device that published this pin can change it.' });
      return;
    }

    const mapPin = await prisma.publicMapPin.update({
      where: { id: request.params.id },
      data: updateData,
      select: {
        id: true,
        title: true,
        description: true,
        photoMime: true,
        photoBase64: true,
        longitude: true,
        latitude: true,
        createdAt: true,
      },
    });
    response.json({ mapPin });
  } catch (error) {
    console.error('Failed to update public map pin:', error);
    response.status(500).json({ error: 'Unable to update public map pin.' });
  }
});

app.delete('/api/map-pins/:id', async (request, response) => {
  const { ownerToken } = request.body ?? {};
  if (typeof ownerToken !== 'string') {
    response.status(403).json({ error: 'Only the device that published this pin can change it.' });
    return;
  }

  try {
    const mapPin = await prisma.publicMapPin.findUnique({
      where: { id: request.params.id },
      select: { ownerToken: true },
    });
    if (!mapPin || mapPin.ownerToken !== ownerToken) {
      response.status(403).json({ error: 'Only the device that published this pin can change it.' });
      return;
    }

    await prisma.publicMapPin.delete({ where: { id: request.params.id } });
    response.status(204).end();
  } catch (error) {
    console.error('Failed to remove public map pin:', error);
    response.status(500).json({ error: 'Unable to remove public map pin.' });
  }
});

async function requireFirebaseUser(request, response, next) {
  if (!firebaseAuth) {
    response.status(503).json({ error: 'Firebase authentication is not configured.' });
    return;
  }

  const authorization = request.get('authorization');
  const [scheme, token] = authorization?.split(' ') ?? [];

  if (scheme !== 'Bearer' || !token) {
    response.status(401).json({ error: 'Sign in is required.' });
    return;
  }

  try {
    request.user = await firebaseAuth.verifyIdToken(token);
    next();
  } catch (error) {
    console.error('Firebase ID token verification failed:', error);
    response.status(401).json({ error: 'Your session is invalid or expired.' });
  }
}

function isAdminFirebaseUser(user) {
  const email = user.email?.trim().toLowerCase();
  const emailVerified = user.email_verified ?? user.emailVerified;
  return (
    adminUserUids.has(user.uid) ||
    (emailVerified === true && Boolean(email) && adminUserEmails.has(email))
  );
}

function requireAdminUser(request, response, next) {
  if (!isAdminFirebaseUser(request.user)) {
    response.status(403).json({ error: 'Admin access is required.' });
    return;
  }
  next();
}

app.get('/api/admin/access', requireFirebaseUser, (request, response) => {
  response.json({ isAdmin: isAdminFirebaseUser(request.user) });
});

app.get('/api/admin/users', requireFirebaseUser, requireAdminUser, async (_request, response) => {
  try {
    const users = [];
    let pageToken;
    do {
      const page = await firebaseAuth.listUsers(1000, pageToken);
      users.push(
        ...page.users.map((user) => ({
          uid: user.uid,
          email: user.email ?? null,
          displayName: user.displayName ?? null,
          disabled: user.disabled,
          role: isAdminFirebaseUser(user) ? 'admin' : 'visitor',
        })),
      );
      pageToken = page.pageToken;
    } while (pageToken);

    response.json({ users });
  } catch (error) {
    console.error('Failed to load Firebase users:', error);
    response.status(500).json({ error: 'Unable to load users.' });
  }
});

app.get('/api/trails', async (_request, response) => {
  try {
    const trails = await prisma.trail.findMany({
      orderBy: { createdAt: 'desc' },
    });
    const trailsWithPhotos = await Promise.all(
      trails.map(async (trail) => {
        if (!trail.photoPath || !s3) {
          return { ...trail, photoUrl: null };
        }

        const photoUrl = await getSignedUrl(
          s3,
          new GetObjectCommand({
            Bucket: storageBucket,
            Key: trail.photoPath,
          }),
          { expiresIn: 60 * 60 },
        );
        return { ...trail, photoUrl };
      }),
    );
    response.json({ trails: trailsWithPhotos });
  } catch (error) {
    console.error('Failed to load trails:', error);
    response.status(500).json({ error: 'Unable to load trails.' });
  }
});

app.post('/api/trails', requireFirebaseUser, async (request, response) => {
  const { name, description, photo } = request.body ?? {};

  if (typeof name !== 'string' || name.trim().length === 0 || name.trim().length > 120) {
    response.status(400).json({ error: 'Trail name must be between 1 and 120 characters.' });
    return;
  }

  if (description != null && typeof description !== 'string') {
    response.status(400).json({ error: 'Trail description must be text.' });
    return;
  }

  if (photo != null) {
    if (
      typeof photo.base64 !== 'string' ||
      !['image/jpeg', 'image/png', 'image/webp'].includes(photo.mimeType)
    ) {
      response.status(400).json({ error: 'Photo must be a JPEG, PNG, or WebP image.' });
      return;
    }
  }

  if (photo && !s3) {
    response.status(503).json({ error: 'Supabase S3-compatible storage is not configured.' });
    return;
  }

  try {
    let photoPath = null;

    if (photo) {
      const imageBuffer = Buffer.from(photo.base64, 'base64');
      if (imageBuffer.length === 0 || imageBuffer.length > 10 * 1024 * 1024) {
        response.status(400).json({ error: 'Photo must be no larger than 10 MB.' });
        return;
      }

      const extension =
        photo.mimeType === 'image/jpeg' ? 'jpg' :
        photo.mimeType === 'image/png' ? 'png' : 'webp';
      photoPath = `${request.user.uid}/${randomUUID()}.${extension}`;

      await s3.send(
        new PutObjectCommand({
          Bucket: storageBucket,
          Key: photoPath,
          Body: imageBuffer,
          ContentType: photo.mimeType,
        }),
      );
    }

    const trail = await prisma.trail.create({
      data: {
        name: name.trim(),
        description: description?.trim() || null,
        photoPath,
      },
    });

    let photoUrl = null;
    if (photoPath) {
      photoUrl = await getSignedUrl(
        s3,
        new GetObjectCommand({
          Bucket: storageBucket,
          Key: photoPath,
        }),
        { expiresIn: 60 * 60 },
      );
    }

    response.status(201).json({ trail: { ...trail, photoUrl } });
  } catch (error) {
    console.error('Failed to create trail:', error);
    response.status(500).json({ error: 'Unable to save trail.' });
  }
});

const port = Number(process.env.PORT ?? 3000);
const server = app.listen(port, '0.0.0.0', () => {
  console.log(`Trail API listening on port ${port}`);
});

async function shutdown() {
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
