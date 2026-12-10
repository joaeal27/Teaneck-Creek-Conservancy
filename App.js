import React, { useEffect, useRef, useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import { Camera, Map as MapLibreMap, Marker } from '@maplibre/maplibre-react-native';
import { openDatabaseAsync } from 'expo-sqlite';
import {
  createUserWithEmailAndPassword,
  getIdToken,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import {
  Alert,
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import length from '@turf/length';
import { firebaseAuth } from './firebaseClient';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000';
const sampleTrailLengthKm = length(
  {
    type: 'Feature',
    properties: {},
    geometry: {
      type: 'LineString',
      coordinates: [
        [-74.0147, 40.8979],
        [-74.0118, 40.8996],
        [-74.009, 40.901],
      ],
    },
  },
  { units: 'kilometers' },
).toFixed(2);
let showcaseDatabase;

function TrailMap({
  pins,
  draftCoordinate,
  selectedPin,
  onMapPress,
  onPinPress,
  onDismissPin,
  onTogglePinVisibility,
  onRemovePin,
  updatingPinId,
  children,
}) {
  return (
    <>
      <View style={styles.mapContainer}>
        <MapLibreMap
          androidView="texture"
          mapStyle="https://tiles.openfreemap.org/styles/liberty"
          onPress={onMapPress}
        >
          <Camera
            initialViewState={{
              center: [-74.0147, 40.8979],
              zoom: 13,
            }}
          />
          {pins.map((pin) => (
            <Marker
              key={pin.id}
              id={`pin-${pin.id}`}
              lngLat={[pin.longitude, pin.latitude]}
              onPress={() => onPinPress(pin)}
            >
              <Pressable
                accessibilityLabel={`Open details for ${pin.title}`}
                accessibilityRole="button"
                onPress={() => onPinPress(pin)}
                style={styles.mapPinMarker}
              >
                <View style={styles.mapPinInner} />
              </Pressable>
            </Marker>
          ))}
          {draftCoordinate ? (
            <Marker
              id="draft-pin"
              lngLat={draftCoordinate}
            >
              <View style={[styles.mapPinMarker, styles.draftMapPinMarker]}>
                <View style={styles.mapPinInner} />
              </View>
            </Marker>
          ) : null}
        </MapLibreMap>
        {selectedPin ? (
          <View style={styles.mapPinPopup}>
            {selectedPin.photoBase64 ? (
              <Image
                source={{
                  uri: `data:${selectedPin.photoMime};base64,${selectedPin.photoBase64}`,
                }}
                style={styles.mapPinPopupPhoto}
              />
            ) : null}
            <View style={styles.mapPinPopupContent}>
              <Text numberOfLines={1} style={styles.mapPinPopupTitle}>
                {selectedPin.title}
              </Text>
              <Text style={styles.mapPinVisibilityLabel}>
                {selectedPin.visibility === 'public'
                  ? 'Public · visible to everyone'
                  : 'Private · only on this device'}
              </Text>
              <Text numberOfLines={3} style={styles.mapPinPopupDescription}>
                {selectedPin.description}
              </Text>
              {selectedPin.visibility === 'private' || selectedPin.isOwner ? (
                <>
                  <Pressable
                    accessibilityRole="button"
                    disabled={updatingPinId === selectedPin.id}
                    onPress={() => onTogglePinVisibility(selectedPin)}
                    style={styles.mapPinPopupAction}
                  >
                    <Text style={styles.mapPinPopupActionText}>
                      {updatingPinId === selectedPin.id
                        ? 'Updating…'
                        : selectedPin.visibility === 'public'
                          ? 'Make private'
                          : 'Make public'}
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    disabled={updatingPinId === selectedPin.id}
                    onPress={() => onRemovePin(selectedPin)}
                    style={styles.mapPinPopupRemove}
                  >
                    <Text style={styles.removeButtonText}>Remove pin</Text>
                  </Pressable>
                </>
              ) : null}
            </View>
            <Pressable
              accessibilityLabel="Close pin details"
              accessibilityRole="button"
              onPress={onDismissPin}
              style={styles.mapPinPopupClose}
            >
              <Text style={styles.mapPinPopupCloseText}>X</Text>
            </Pressable>
          </View>
        ) : null}
      </View>
      {children}
      <Text style={styles.mapCaption}>
        Turf.js GeoJSON example: sample trail length is {sampleTrailLengthKm} km.
      </Text>
    </>
  );
}

function TabIcon({ page, active }) {
  const color = active ? '#286343' : '#53665A';

  if (page === 'Home') {
    return (
      <View accessibilityElementsHidden style={styles.tabIcon}>
        <View style={[styles.homeRoofLeft, { backgroundColor: color }]} />
        <View style={[styles.homeRoofRight, { backgroundColor: color }]} />
        <View style={[styles.homeBody, { borderColor: color }]}>
          <View style={[styles.homeDoor, { backgroundColor: color }]} />
        </View>
      </View>
    );
  }

  if (page === 'Map') {
    return (
      <View accessibilityElementsHidden style={[styles.tabIcon, styles.mapIcon]}>
        <View style={[styles.mapFold, { borderColor: color }]}>
          <View style={[styles.mapFoldLine, { backgroundColor: color }]} />
          <View style={[styles.mapFoldLine, { backgroundColor: color }]} />
        </View>
      </View>
    );
  }

  if (page === 'AI') {
    return (
      <View
        accessibilityElementsHidden
        style={[styles.tabIconBadge, { borderColor: color }]}
      >
        <Text style={[styles.tabIconBadgeText, { color }]}>AI</Text>
      </View>
    );
  }

  return (
    <View
      accessibilityElementsHidden
      style={[styles.tabIconBadge, styles.questionIconBadge, { borderColor: color }]}
    >
      <Text style={[styles.questionIconText, { color }]}>?</Text>
    </View>
  );
}

function MapPinBuilder({
  draftCoordinate,
  pinTitle,
  pinDescription,
  pinPhoto,
  pinVisibility,
  mapPinError,
  isSavingMapPin,
  onTitleChange,
  onDescriptionChange,
  onVisibilityChange,
  onChooseLocation,
  onChoosePhoto,
  onSave,
}) {
  return (
    <>
      <Text style={styles.mapPinHelp}>
        {draftCoordinate
          ? `Location selected (${draftCoordinate[1].toFixed(4)}, ${draftCoordinate[0].toFixed(4)}).`
          : 'Choose a location on the map before saving.'}
      </Text>
      {!draftCoordinate ? (
        <Pressable
          accessibilityRole="button"
          onPress={onChooseLocation}
          style={styles.secondaryButton}
        >
          <Text style={styles.secondaryButtonText}>Choose location on map</Text>
        </Pressable>
      ) : null}
      <TextInput
        onChangeText={onTitleChange}
        placeholder="Pin title"
        placeholderTextColor="#7B8A7F"
        style={styles.input}
        value={pinTitle}
      />
      <TextInput
        multiline
        onChangeText={onDescriptionChange}
        placeholder="Pin description"
        placeholderTextColor="#7B8A7F"
        style={[styles.input, styles.mapPinDescriptionInput]}
        value={pinDescription}
      />
      <Text style={styles.label}>Who can see this pin?</Text>
      <View style={styles.pinVisibilityOptions}>
        {['private', 'public'].map((visibility) => (
          <Pressable
            accessibilityRole="radio"
            accessibilityState={{ checked: pinVisibility === visibility }}
            key={visibility}
            onPress={() => onVisibilityChange(visibility)}
            style={[
              styles.pinVisibilityOption,
              pinVisibility === visibility && styles.pinVisibilityOptionSelected,
            ]}
          >
            <Text
              style={[
                styles.pinVisibilityOptionText,
                pinVisibility === visibility && styles.pinVisibilityOptionTextSelected,
              ]}
            >
              {visibility === 'private' ? 'Private' : 'Public'}
            </Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.pinVisibilityHelp}>
        {pinVisibility === 'public'
          ? 'Public pins, including their location and photo, can be seen by everyone.'
          : 'Private pins stay on this device and are not shared.'}
      </Text>
      {pinPhoto ? (
        <Image
          accessibilityLabel="Selected map pin photo"
          source={{ uri: `data:${pinPhoto.mimeType};base64,${pinPhoto.base64}` }}
          style={styles.trailPhotoPreview}
        />
      ) : null}
      <Pressable
        accessibilityRole="button"
        onPress={onChoosePhoto}
        style={styles.secondaryButton}
      >
        <Text style={styles.secondaryButtonText}>
          {pinPhoto ? 'Change photo' : 'Choose photo (optional)'}
        </Text>
      </Pressable>
      {mapPinError ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {mapPinError}
        </Text>
      ) : null}
      <Pressable
        accessibilityRole="button"
        disabled={isSavingMapPin}
        onPress={onSave}
        style={[
          styles.primaryButton,
          isSavingMapPin && styles.disabledButton,
        ]}
      >
        {isSavingMapPin ? (
          <ActivityIndicator color="#FFFFFF" />
        ) : (
          <Text style={styles.primaryButtonText}>Save map pin</Text>
        )}
      </Pressable>
    </>
  );
}

function LoginScreen({
  email,
  password,
  isCreatingAccount,
  isSubmitting,
  errorMessage,
  isAuthConfigured,
  onEmailChange,
  onPasswordChange,
  onSubmit,
  onToggleMode,
  onContinueAsGuest,
}) {
  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.loginCard}>
            <Text style={styles.brand}>TEANECK CREEK CONSERVANCY</Text>
            <Text style={styles.title}>
              {isCreatingAccount ? 'Join the Conservancy' : 'Welcome back'}
            </Text>
            <Text style={styles.subtitle}>
              Sign in to share trails and contribute to the community.
            </Text>

            {isAuthConfigured ? (
              <>
                <Text style={styles.label}>Email</Text>
                <TextInput
                  autoCapitalize="none"
                  autoComplete="email"
                  autoCorrect={false}
                  keyboardType="email-address"
                  onChangeText={onEmailChange}
                  placeholder="you@example.com"
                  placeholderTextColor="#7B8A7F"
                  returnKeyType="next"
                  style={styles.input}
                  textContentType="emailAddress"
                  value={email}
                />
                <Text style={styles.label}>Password</Text>
                <TextInput
                  autoCapitalize="none"
                  autoComplete={isCreatingAccount ? 'new-password' : 'current-password'}
                  onChangeText={onPasswordChange}
                  onSubmitEditing={onSubmit}
                  placeholder="Enter your password"
                  placeholderTextColor="#7B8A7F"
                  returnKeyType="done"
                  secureTextEntry
                  style={styles.input}
                  textContentType={isCreatingAccount ? 'newPassword' : 'password'}
                  value={password}
                />
                {errorMessage ? (
                  <Text accessibilityRole="alert" style={styles.error}>
                    {errorMessage}
                  </Text>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  disabled={isSubmitting}
                  onPress={onSubmit}
                  style={[styles.primaryButton, isSubmitting && styles.disabledButton]}
                >
                  {isSubmitting ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.primaryButtonText}>
                      {isCreatingAccount ? 'Create account' : 'Sign in'}
                    </Text>
                  )}
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={isSubmitting}
                  onPress={onToggleMode}
                  style={styles.modeButton}
                >
                  <Text style={styles.modeButtonText}>
                    {isCreatingAccount
                      ? 'Already have an account? Sign in'
                      : 'New here? Create an account'}
                  </Text>
                </Pressable>
              </>
            ) : (
              <Text style={styles.authUnavailable}>
                Firebase sign-in is not configured. Add the Firebase EXPO_PUBLIC values
                from .env.example to .env and restart Expo, or continue as a guest.
              </Text>
            )}

            <View style={styles.loginDivider} />
            <Pressable
              accessibilityRole="button"
              onPress={onContinueAsGuest}
              style={[styles.secondaryButton, styles.loginGuestButton]}
            >
              <Text style={styles.secondaryButtonText}>Continue as guest</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

async function requestApi(path, options = {}, user = null) {
  const token = user && firebaseAuth ? await getIdToken(user) : null;
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  });
  const result = response.status === 204 ? {} : await response.json();

  if (!response.ok) {
    throw new Error(result.error ?? 'The request could not be completed.');
  }

  return result;
}

async function initializeSQLiteShowcaseDatabase() {
  if (!showcaseDatabase) {
    showcaseDatabase = await openDatabaseAsync('tcc-showcase.db');
  }

  await showcaseDatabase.execAsync(`
    CREATE TABLE IF NOT EXISTS showcase_trails (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT
    );
    CREATE TABLE IF NOT EXISTS showcase_metadata (
      key TEXT PRIMARY KEY NOT NULL
    );
    CREATE TABLE IF NOT EXISTS map_pins (
      id INTEGER PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      photo_mime TEXT NOT NULL,
      photo_base64 TEXT NOT NULL,
      longitude REAL NOT NULL,
      latitude REAL NOT NULL,
      visibility TEXT NOT NULL DEFAULT 'private',
      remote_id TEXT,
      owner_token TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);
  const mapPinColumns = await showcaseDatabase.getAllAsync('PRAGMA table_info(map_pins)');
  const existingMapPinColumns = new Set(mapPinColumns.map((column) => column.name));
  if (!existingMapPinColumns.has('visibility')) {
    await showcaseDatabase.execAsync(
      "ALTER TABLE map_pins ADD COLUMN visibility TEXT NOT NULL DEFAULT 'private'",
    );
  }
  if (!existingMapPinColumns.has('remote_id')) {
    await showcaseDatabase.execAsync('ALTER TABLE map_pins ADD COLUMN remote_id TEXT');
  }
  if (!existingMapPinColumns.has('owner_token')) {
    await showcaseDatabase.execAsync('ALTER TABLE map_pins ADD COLUMN owner_token TEXT');
  }

  const seedMarker = await showcaseDatabase.getFirstAsync(
    'SELECT key FROM showcase_metadata WHERE key = ?',
    'sample-trails-seeded',
  );
  if (!seedMarker) {
    await showcaseDatabase.execAsync(`
      INSERT OR IGNORE INTO showcase_trails (id, name, description)
      VALUES
        (1, 'Overpeck Creek Trail', 'A sample trail saved on this device.'),
        (2, 'Forest Edge Walk', 'SQLite keeps this demo data available offline.');
      INSERT INTO showcase_metadata (key) VALUES ('sample-trails-seeded');
    `);
  }
}

async function getSQLiteShowcaseTrails() {
  await initializeSQLiteShowcaseDatabase();
  return showcaseDatabase.getAllAsync(
    'SELECT id, name, description FROM showcase_trails ORDER BY id',
  );
}

async function addSQLiteShowcaseTrail() {
  await getSQLiteShowcaseTrails();
  await showcaseDatabase.runAsync(
    'INSERT INTO showcase_trails (name, description) VALUES (?, ?)',
    'Creekside Photo Walk',
    'Added from the SQLite write demo on this device.',
  );
  return getSQLiteShowcaseTrails();
}

async function removeSQLiteShowcaseTrail(id) {
  await initializeSQLiteShowcaseDatabase();
  const result = await showcaseDatabase.runAsync(
    'DELETE FROM showcase_trails WHERE id = ?',
    id,
  );
  if (result.changes === 0) {
    throw new Error('This trail is no longer in the local database.');
  }
  return getSQLiteShowcaseTrails();
}

async function getSQLiteMapPins() {
  await initializeSQLiteShowcaseDatabase();
  const pins = await showcaseDatabase.getAllAsync(
    `SELECT id, title, description, photo_mime AS photoMime,
      photo_base64 AS photoBase64, longitude, latitude,
      visibility, remote_id AS remoteId, owner_token AS ownerToken
     FROM map_pins ORDER BY id DESC`,
  );
  return pins.map((pin) => ({ ...pin, isOwner: Boolean(pin.ownerToken) }));
}

async function addSQLiteMapPin(pin) {
  await initializeSQLiteShowcaseDatabase();
  await showcaseDatabase.runAsync(
    `INSERT INTO map_pins
      (title, description, photo_mime, photo_base64, longitude, latitude, visibility, remote_id, owner_token)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    pin.title,
    pin.description,
    pin.photoMime,
    pin.photoBase64,
    pin.longitude,
    pin.latitude,
    pin.visibility ?? 'private',
    pin.remoteId ?? null,
    pin.ownerToken ?? null,
  );
  return getSQLiteMapPins();
}

async function updateSQLiteMapPinSharing(id, visibility, remoteId = null, ownerToken = null) {
  await initializeSQLiteShowcaseDatabase();
  const result = await showcaseDatabase.runAsync(
    `UPDATE map_pins
     SET visibility = ?, remote_id = ?, owner_token = ?
     WHERE id = ?`,
    visibility,
    remoteId,
    ownerToken,
    id,
  );
  if (result.changes === 0) {
    throw new Error('This map pin no longer exists on this device.');
  }
  return getSQLiteMapPins();
}

async function removeSQLiteMapPin(id) {
  await initializeSQLiteShowcaseDatabase();
  const result = await showcaseDatabase.runAsync(
    'DELETE FROM map_pins WHERE id = ?',
    id,
  );
  if (result.changes === 0) {
    throw new Error('This map pin no longer exists.');
  }
  return getSQLiteMapPins();
}

function getAuthErrorMessage(code) {
  const messages = {
    'auth/email-already-in-use': 'An account already exists for this email.',
    'auth/invalid-api-key': 'The Firebase API key is invalid. Check the app configuration.',
    'auth/invalid-credential': 'The email or password is incorrect.',
    'auth/invalid-email': 'Enter a valid email address.',
    'auth/network-request-failed': 'Network error. Check your connection and try again.',
    'auth/operation-not-allowed': 'Email/password sign-in is disabled in Firebase Authentication.',
    'auth/too-many-requests': 'Too many attempts. Please wait and try again.',
    'auth/user-disabled': 'This account is disabled in Firebase Authentication.',
    'auth/user-not-found': 'No account was found for this email.',
    'auth/weak-password': 'Choose a stronger password.',
    'auth/wrong-password': 'The email or password is incorrect.',
  };

  return messages[code] ??
    `Authentication failed (${code}). Check that the account is registered in this Firebase project and Email/Password sign-in is enabled.`;
}

export default function App() {
  const mapPageScrollRef = useRef(null);
  const [user, setUser] = useState(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [isGuest, setIsGuest] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isCreatingAccount, setIsCreatingAccount] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [trails, setTrails] = useState([]);
  const [trailName, setTrailName] = useState('');
  const [trailDescription, setTrailDescription] = useState('');
  const [trailPhoto, setTrailPhoto] = useState(null);
  const [isLoadingTrails, setIsLoadingTrails] = useState(false);
  const [isSavingTrail, setIsSavingTrail] = useState(false);
  const [trailError, setTrailError] = useState('');
  const [isShowcaseVisible, setIsShowcaseVisible] = useState(false);
  const [isLoadingShowcase, setIsLoadingShowcase] = useState(false);
  const [showcaseTrails, setShowcaseTrails] = useState([]);
  const [showcaseError, setShowcaseError] = useState('');
  const [isSQLiteShowcaseVisible, setIsSQLiteShowcaseVisible] = useState(false);
  const [isLoadingSQLiteShowcase, setIsLoadingSQLiteShowcase] = useState(false);
  const [sqliteTrails, setSQLiteTrails] = useState([]);
  const [sqliteError, setSQLiteError] = useState('');
  const [isWritingSQLiteDemo, setIsWritingSQLiteDemo] = useState(false);
  const [removingSQLiteTrailId, setRemovingSQLiteTrailId] = useState(null);
  const [sqliteStatusMessage, setSQLiteStatusMessage] = useState('');
  const [mapPins, setMapPins] = useState([]);
  const [draftPinCoordinate, setDraftPinCoordinate] = useState(null);
  const [pinTitle, setPinTitle] = useState('');
  const [pinDescription, setPinDescription] = useState('');
  const [pinPhoto, setPinPhoto] = useState(null);
  const [pinVisibility, setPinVisibility] = useState('private');
  const [selectedMapPin, setSelectedMapPin] = useState(null);
  const [mapPinError, setMapPinError] = useState('');
  const [isSavingMapPin, setIsSavingMapPin] = useState(false);
  const [updatingMapPinId, setUpdatingMapPinId] = useState(null);
  const [selectedRecommendedTrail, setSelectedRecommendedTrail] = useState(null);
  const [activePage, setActivePage] = useState('Home');
  const [feedbackText, setFeedbackText] = useState('');
  const [feedbackStatus, setFeedbackStatus] = useState('');
  const [feedbackError, setFeedbackError] = useState('');
  const [isSubmittingFeedback, setIsSubmittingFeedback] = useState(false);

  async function loadMapPins(isCurrent = () => true) {
    const localPins = await getSQLiteMapPins();
    if (!isCurrent()) return;
    setMapPins(localPins);

    try {
      const { mapPins: publicPins } = await requestApi('/api/map-pins');
      if (!isCurrent()) return;
      const localPinsByRemoteId = new Map(
        localPins
          .filter((pin) => pin.remoteId)
          .map((pin) => [pin.remoteId, pin]),
      );
      const publicIds = new Set(publicPins.map((pin) => pin.id));
      const sharedPins = publicPins.map((pin) => {
        const localPin = localPinsByRemoteId.get(pin.id);
        return {
          ...pin,
          id: localPin?.id ?? pin.id,
          visibility: 'public',
          remoteId: pin.id,
          ownerToken: localPin?.ownerToken ?? null,
          isOwner: Boolean(localPin?.ownerToken),
        };
      });
      const privateOrUnsyncedPins = localPins.filter(
        (pin) => pin.visibility !== 'public' || !pin.remoteId || !publicIds.has(pin.remoteId),
      );
      setMapPins([...sharedPins, ...privateOrUnsyncedPins]);
      setMapPinError('');
    } catch (error) {
      setMapPinError(`Unable to load public pins: ${error.message}`);
    }
  }

  useEffect(() => {
    let isCurrent = true;
    loadMapPins(() => isCurrent)
      .catch((error) => {
        if (isCurrent) setMapPinError(`Unable to load public pins: ${error.message}`);
      });
    return () => {
      isCurrent = false;
    };
  }, []);

  useEffect(() => {
    if (!firebaseAuth) {
      setIsAuthReady(true);
      return;
    }

    return onAuthStateChanged(
      firebaseAuth,
      (nextUser) => {
        setUser(nextUser);
        if (nextUser) setIsGuest(false);
        setIsAuthReady(true);
      },
      (error) => {
        setErrorMessage(error.message);
        setIsAuthReady(true);
      },
    );
  }, []);

  useEffect(() => {
    if (!user) {
      setTrails([]);
      return;
    }

    let isCurrent = true;
    setIsLoadingTrails(true);
    setTrailError('');
    requestApi('/api/trails', {}, user)
      .then((result) => {
        if (isCurrent) setTrails(result.trails);
      })
      .catch((error) => {
        if (isCurrent) setTrailError(error.message);
      })
      .finally(() => {
        if (isCurrent) setIsLoadingTrails(false);
      });

    return () => {
      isCurrent = false;
    };
  }, [user]);

  async function handleSubmit() {
    setErrorMessage('');
    const trimmedEmail = email.trim();

    if (!trimmedEmail || !password) {
      setErrorMessage('Enter your email and password.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (!firebaseAuth) {
        throw new Error('Firebase authentication is disabled for this build.');
      }

      if (isCreatingAccount) {
        await createUserWithEmailAndPassword(firebaseAuth, trimmedEmail, password);
      } else {
        await signInWithEmailAndPassword(firebaseAuth, trimmedEmail, password);
      }
      setIsGuest(false);
    } catch (error) {
      setErrorMessage(
        error?.code
          ? getAuthErrorMessage(error.code)
          : error.message,
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleSignOut() {
    setErrorMessage('');
    try {
      if (!firebaseAuth) {
        throw new Error('Firebase authentication is disabled for this build.');
      }

      await signOut(firebaseAuth);
    } catch {
      setErrorMessage('Could not sign out. Please try again.');
    }
  }

  async function handleShowcasePress() {
    if (isShowcaseVisible) {
      setIsShowcaseVisible(false);
      return;
    }

    setIsShowcaseVisible(true);
    setIsLoadingShowcase(true);
    setShowcaseError('');
    try {
      const result = await requestApi('/api/trails');
      setShowcaseTrails(result.trails);
    } catch (error) {
      setShowcaseError(error.message);
    } finally {
      setIsLoadingShowcase(false);
    }
  }

  async function handleSQLiteShowcasePress() {
    if (isSQLiteShowcaseVisible) {
      setIsSQLiteShowcaseVisible(false);
      return;
    }

    setIsSQLiteShowcaseVisible(true);
    setIsLoadingSQLiteShowcase(true);
    setSQLiteError('');
    try {
      const result = await getSQLiteShowcaseTrails();
      setSQLiteTrails(result);
    } catch (error) {
      setSQLiteError(error.message);
    } finally {
      setIsLoadingSQLiteShowcase(false);
    }
  }

  async function handleWriteSQLiteDemo() {
    setIsWritingSQLiteDemo(true);
    setSQLiteError('');
    setSQLiteStatusMessage('');
    try {
      const result = await addSQLiteShowcaseTrail();
      setSQLiteTrails(result);
      setSQLiteStatusMessage('Saved to the on-device SQLite database.');
    } catch (error) {
      setSQLiteError(error.message);
    } finally {
      setIsWritingSQLiteDemo(false);
    }
  }

  async function handleRemoveSQLiteTrail(trail) {
    setRemovingSQLiteTrailId(trail.id);
    setSQLiteError('');
    setSQLiteStatusMessage('');
    try {
      const result = await removeSQLiteShowcaseTrail(trail.id);
      setSQLiteTrails(result);
      setSQLiteStatusMessage('Removed from the on-device SQLite database.');
    } catch (error) {
      setSQLiteError(error.message);
    } finally {
      setRemovingSQLiteTrailId(null);
    }
  }

  function confirmRemoveSQLiteTrail(trail) {
    Alert.alert(
      'Remove local trail?',
      `Remove "${trail.name}" from this device? This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => handleRemoveSQLiteTrail(trail),
        },
      ],
    );
  }

  async function handleChoosePhoto() {
    setTrailError('');
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setTrailError('Photo library permission is required.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      quality: 0.8,
      base64: true,
    });

    if (result.canceled || !result.assets[0]) {
      return;
    }

    const asset = result.assets[0];
    if (!asset.base64) {
      setTrailError('This photo could not be read.');
      return;
    }
    if (asset.fileSize && asset.fileSize > 10 * 1024 * 1024) {
      setTrailError('Photo must be no larger than 10 MB.');
      return;
    }

    setTrailPhoto({
      base64: asset.base64,
      mimeType: asset.mimeType ?? 'image/jpeg',
    });
  }

  function handleMapPress(event) {
    const coordinate =
      event?.nativeEvent?.lngLat ?? event?.lngLat;
    if (!coordinate) {
      return;
    }
    const tappedExistingPin = mapPins.some((pin) => (
      Math.abs(pin.longitude - coordinate[0]) < 0.0005 &&
      Math.abs(pin.latitude - coordinate[1]) < 0.0005
    ));
    if (tappedExistingPin) {
      return;
    }
    setDraftPinCoordinate([coordinate[0], coordinate[1]]);
    setSelectedMapPin(null);
    setMapPinError('');
  }

  function handleMapPinPress(pin) {
    setDraftPinCoordinate(null);
    setSelectedMapPin(pin);
  }

  function handleChooseMapPinLocation() {
    setMapPinError('');
    mapPageScrollRef.current?.scrollTo({ y: 0, animated: true });
  }

  async function handleChooseMapPinPhoto() {
    setMapPinError('');
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setMapPinError('Photo library permission is required.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      quality: 0.8,
      base64: true,
    });

    if (result.canceled || !result.assets[0]) {
      return;
    }

    const asset = result.assets[0];
    if (!asset.base64) {
      setMapPinError('This photo could not be read.');
      return;
    }
    if (asset.fileSize && asset.fileSize > 10 * 1024 * 1024) {
      setMapPinError('Photo must be no larger than 10 MB.');
      return;
    }

    setPinPhoto({
      base64: asset.base64,
      mimeType: asset.mimeType ?? 'image/jpeg',
    });
  }

  async function handleSaveMapPin() {
    if (!draftPinCoordinate) {
      setMapPinError('Choose a location on the map before saving.');
      return;
    }
    if (!pinTitle.trim() || !pinDescription.trim()) {
      setMapPinError('Add a title and description before saving.');
      return;
    }

    setIsSavingMapPin(true);
    setMapPinError('');
    try {
      const pins = await addSQLiteMapPin({
        title: pinTitle.trim(),
        description: pinDescription.trim(),
        photoMime: pinPhoto?.mimeType ?? '',
        photoBase64: pinPhoto?.base64 ?? '',
        longitude: draftPinCoordinate[0],
        latitude: draftPinCoordinate[1],
        visibility: 'private',
      });
      setMapPins(pins);
      const savedPin = pins[0];
      setSelectedMapPin(savedPin);

      if (pinVisibility === 'public') {
        try {
          const { mapPin, ownerToken } = await requestApi('/api/map-pins', {
            method: 'POST',
            body: JSON.stringify({
              title: savedPin.title,
              description: savedPin.description,
              photoMime: savedPin.photoMime || null,
              photoBase64: savedPin.photoBase64 || null,
              longitude: savedPin.longitude,
              latitude: savedPin.latitude,
            }),
          });
          try {
            await updateSQLiteMapPinSharing(savedPin.id, 'public', mapPin.id, ownerToken);
          } catch (error) {
            await requestApi(`/api/map-pins/${mapPin.id}`, {
              method: 'DELETE',
              body: JSON.stringify({ ownerToken }),
            });
            throw error;
          }
          await loadMapPins();
          setSelectedMapPin({
            ...mapPin,
            id: savedPin.id,
            visibility: 'public',
            remoteId: mapPin.id,
            ownerToken,
            isOwner: true,
          });
        } catch (error) {
          setMapPinError(`Pin saved privately because it could not be published: ${error.message}`);
        }
      }

      setDraftPinCoordinate(null);
      setPinTitle('');
      setPinDescription('');
      setPinPhoto(null);
      setPinVisibility('private');
    } catch (error) {
      setMapPinError(error.message);
    } finally {
      setIsSavingMapPin(false);
    }
  }

  async function handleToggleMapPinVisibility(pin) {
    if (pin.visibility === 'public' && !pin.isOwner) {
      return;
    }

    setUpdatingMapPinId(pin.id);
    setMapPinError('');
    try {
      if (pin.visibility === 'public') {
        await requestApi(`/api/map-pins/${pin.remoteId}`, {
          method: 'DELETE',
          body: JSON.stringify({ ownerToken: pin.ownerToken }),
        });
        const pins = await updateSQLiteMapPinSharing(pin.id, 'private');
        setMapPins(pins);
        setSelectedMapPin({
          ...pin,
          visibility: 'private',
          remoteId: null,
          ownerToken: null,
          isOwner: false,
        });
      } else {
        const { mapPin, ownerToken } = await requestApi('/api/map-pins', {
          method: 'POST',
          body: JSON.stringify({
            title: pin.title,
            description: pin.description,
            photoMime: pin.photoMime || null,
            photoBase64: pin.photoBase64 || null,
            longitude: pin.longitude,
            latitude: pin.latitude,
          }),
        });
        try {
          await updateSQLiteMapPinSharing(pin.id, 'public', mapPin.id, ownerToken);
        } catch (error) {
          await requestApi(`/api/map-pins/${mapPin.id}`, {
            method: 'DELETE',
            body: JSON.stringify({ ownerToken }),
          });
          throw error;
        }
        await loadMapPins();
        setSelectedMapPin({
          ...mapPin,
          id: pin.id,
          visibility: 'public',
          remoteId: mapPin.id,
          ownerToken,
          isOwner: true,
        });
      }
    } catch (error) {
      setMapPinError(error.message);
    } finally {
      setUpdatingMapPinId(null);
    }
  }

  async function handleRemoveMapPin(pin) {
    try {
      if (pin.visibility === 'public') {
        if (!pin.isOwner || !pin.ownerToken) {
          setMapPinError('Only the device that published this pin can remove it.');
          return;
        }
        await requestApi(`/api/map-pins/${pin.remoteId}`, {
          method: 'DELETE',
          body: JSON.stringify({ ownerToken: pin.ownerToken }),
        });
      }
      const pins = await removeSQLiteMapPin(pin.id);
      setMapPins(pins);
      setSelectedMapPin(null);
      setMapPinError('');
      if (pin.visibility === 'public') {
        await loadMapPins();
      }
    } catch (error) {
      setMapPinError(error.message);
    }
  }

  function confirmRemoveMapPin(pin) {
    Alert.alert(
      'Remove map pin?',
      pin.visibility === 'public'
        ? `Remove "${pin.title}" for everyone?`
        : `Remove "${pin.title}" from this device?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => handleRemoveMapPin(pin),
        },
      ],
    );
  }

  async function handleCreateTrail() {
    setTrailError('');
    setIsSavingTrail(true);
    try {
      const result = await requestApi('/api/trails', {
        method: 'POST',
        body: JSON.stringify({
          name: trailName.trim(),
          description: trailDescription.trim() || null,
          photo: trailPhoto,
        }),
      }, user);
      setTrails((current) => [result.trail, ...current]);
      setTrailName('');
      setTrailDescription('');
      setTrailPhoto(null);
    } catch (error) {
      setTrailError(error.message);
    } finally {
      setIsSavingTrail(false);
    }
  }

  async function handleSubmitFeedback() {
    setIsSubmittingFeedback(true);
    setFeedbackError('');
    setFeedbackStatus('');

    try {
      await requestApi('/api/feedback', {
        method: 'POST',
        body: JSON.stringify({ message: feedbackText.trim() }),
      });
      setFeedbackText('');
      setFeedbackStatus('Thank you. Your feedback has been recorded.');
    } catch (error) {
      setFeedbackError(error.message);
    } finally {
      setIsSubmittingFeedback(false);
    }
  }

  const pages = ['Home', 'Map', 'AI', 'Feedback'];

  if (!isAuthReady) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.authLoading}>
          <ActivityIndicator color="#286343" size="large" />
          <Text style={styles.authLoadingText}>Checking your account…</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!user && !isGuest) {
    return (
      <LoginScreen
        email={email}
        errorMessage={errorMessage}
        isAuthConfigured={Boolean(firebaseAuth)}
        isCreatingAccount={isCreatingAccount}
        isSubmitting={isSubmitting}
        onContinueAsGuest={() => {
          setErrorMessage('');
          setIsGuest(true);
        }}
        onEmailChange={setEmail}
        onPasswordChange={setPassword}
        onSubmit={handleSubmit}
        onToggleMode={() => {
          setErrorMessage('');
          setIsCreatingAccount((current) => !current);
        }}
        password={password}
      />
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.dashboardContent}
          keyboardShouldPersistTaps="handled"
          ref={mapPageScrollRef}
        >
          <View style={styles.content}>
            {activePage === 'Home' ? (
              <>
                <Text style={styles.brand}>TEANECK CREEK CONSERVANCY</Text>
                <Text style={styles.title}>Welcome to Teaneck Creek Conservancy</Text>

                <Text style={styles.sectionTitle}>Upcoming events</Text>
                <View style={styles.featureCard}>
                  <Text style={styles.cardTitle}>Creek Cleanup</Text>
                  <Text style={styles.trailDescription}>
                    Saturday, 9:00 AM - 11:00 AM
                  </Text>
                </View>
                <View style={styles.featureCard}>
                  <Text style={styles.cardTitle}>Birdwatching Walk</Text>
                  <Text style={styles.trailDescription}>
                    Sunday, 8:00 AM - 9:30 AM
                  </Text>
                </View>

                <Text style={styles.sectionTitle}>Today's features</Text>
                <View style={styles.featureCard}>
                  <Text style={styles.cardTitle}>Seasonal spotlight</Text>
                  <Text style={styles.trailDescription}>
                    Look for migrating songbirds and changing autumn leaves along the creek.
                  </Text>
                </View>
                <View style={styles.featureCard}>
                  <Text style={styles.cardTitle}>Trail conditions</Text>
                  <Text style={styles.trailDescription}>
                    Trails are open. After rain, expect damp sections and muddy paths.
                  </Text>
                </View>
                {user ? (
                  <Pressable style={styles.secondaryButton} onPress={handleSignOut}>
                    <Text style={styles.secondaryButtonText}>Sign out</Text>
                  </Pressable>
                ) : (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      setErrorMessage('');
                      setIsGuest(false);
                    }}
                    style={styles.secondaryButton}
                  >
                    <Text style={styles.secondaryButtonText}>Sign in or create an account</Text>
                  </Pressable>
                )}
              </>
            ) : null}

            {activePage === 'Map' ? (
              <>
                <Text style={styles.brand}>TEANECK CREEK CONSERVANCY</Text>
                <Text style={styles.title}>Map</Text>
                <TrailMap
                  draftCoordinate={draftPinCoordinate}
                  onDismissPin={() => setSelectedMapPin(null)}
                  onMapPress={handleMapPress}
                  onPinPress={handleMapPinPress}
                  onRemovePin={confirmRemoveMapPin}
                  onTogglePinVisibility={handleToggleMapPinVisibility}
                  pins={mapPins}
                  selectedPin={selectedMapPin}
                  updatingPinId={updatingMapPinId}
                >
                  <MapPinBuilder
                    draftCoordinate={draftPinCoordinate}
                    isSavingMapPin={isSavingMapPin}
                    mapPinError={mapPinError}
                    onChooseLocation={handleChooseMapPinLocation}
                    onChoosePhoto={handleChooseMapPinPhoto}
                    onDescriptionChange={setPinDescription}
                    onSave={handleSaveMapPin}
                    onTitleChange={setPinTitle}
                    onVisibilityChange={setPinVisibility}
                    pinDescription={pinDescription}
                    pinPhoto={pinPhoto}
                    pinTitle={pinTitle}
                    pinVisibility={pinVisibility}
                  />
                </TrailMap>

                <Text style={styles.sectionTitle}>Trail recommendations</Text>
                {[
                  {
                    name: 'Creekside Loop',
                    length: '1.2 miles',
                    difficulty: 'Easy',
                    elevationGain: '20 ft',
                    estimatedTime: '35 min',
                    path: 'Mostly flat, with gentle slopes.',
                    image: require('./assets/teaneck-creek-forest.jpg'),
                    imageCredit: 'Trail scenery · Unsplash',
                    sightings: 'Wood ducks, red-winged blackbirds, and turtles',
                  },
                  {
                    name: 'Forest Ridge Trail',
                    length: '2.4 miles',
                    difficulty: 'Moderate',
                    elevationGain: '65 ft',
                    estimatedTime: '1 hr 15 min',
                    path: 'Rolling terrain with a gradual uphill ridge section.',
                    image: require('./assets/forest-ridge-trail.jpg'),
                    imageCredit: 'Photo: Sanzzu · Wikimedia Commons · CC BY-SA 4.0',
                    sightings: 'Woodpeckers, deer, and seasonal wildflowers',
                  },
                  {
                    name: 'Wetland Boardwalk',
                    length: '0.8 miles',
                    difficulty: 'Easy',
                    elevationGain: '10 ft',
                    estimatedTime: '25 min',
                    path: 'Flat boardwalk with a short, level approach.',
                    image: require('./assets/wetland-boardwalk.jpg'),
                    imageCredit: 'Photo: Alpsdake · Wikimedia Commons · CC BY-SA 4.0',
                    sightings: 'Herons, frogs, dragonflies, and marsh birds',
                  },
                ].map((trail) => (
                  <View key={trail.name} style={styles.featureCard}>
                    <Text style={styles.cardTitle}>{trail.name}</Text>
                    <Text style={styles.trailDescription}>
                      {trail.length} · {trail.difficulty}
                    </Text>
                    <Text style={styles.trailDescription}>
                      Expected sightings: {trail.sightings}
                    </Text>
                    <Pressable
                      accessibilityLabel={`View details for ${trail.name}`}
                      accessibilityRole="button"
                      onPress={() => setSelectedRecommendedTrail(trail)}
                      style={styles.trailViewButton}
                    >
                      <Text style={styles.trailViewButtonText}>View</Text>
                    </Pressable>
                  </View>
                ))}
              </>
            ) : null}

            {activePage === 'AI' ? (
              <>
                <Text style={styles.brand}>TEANECK CREEK CONSERVANCY</Text>
                <Text style={styles.title}>AI Guide</Text>
                <View style={styles.featureCard}>
                  <Text style={styles.trailDescription}>
                    AI-powered trail guidance is coming soon. Ask about trails, wildlife,
                    accessibility, and conservancy events here in the future.
                  </Text>
                </View>
              </>
            ) : null}

            {activePage === 'Feedback' ? (
              <>
                <Text style={styles.brand}>TEANECK CREEK CONSERVANCY</Text>
                <Text style={styles.title}>Report an issue here</Text>
                <TextInput
                  maxLength={5000}
                  multiline
                  onChangeText={(text) => {
                    setFeedbackText(text);
                    setFeedbackStatus('');
                    setFeedbackError('');
                  }}
                  placeholder="Describe the issue or share your feedback..."
                  placeholderTextColor="#7B8A7F"
                  style={[styles.input, styles.feedbackInput]}
                  value={feedbackText}
                />
                <Pressable
                  accessibilityRole="button"
                  disabled={!feedbackText.trim() || isSubmittingFeedback}
                  onPress={handleSubmitFeedback}
                  style={[
                    styles.primaryButton,
                    (!feedbackText.trim() || isSubmittingFeedback) && styles.disabledButton,
                  ]}
                >
                  {isSubmittingFeedback ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.primaryButtonText}>Submit feedback</Text>
                  )}
                </Pressable>
                {feedbackError ? (
                  <Text style={styles.error}>{feedbackError}</Text>
                ) : null}
                {feedbackStatus ? (
                  <Text style={styles.successMessage}>{feedbackStatus}</Text>
                ) : null}
              </>
            ) : null}
          </View>
        </ScrollView>

        <View style={styles.tabBar}>
          {pages.map((page) => (
            <Pressable
              accessibilityRole="tab"
              accessibilityLabel={page}
              accessibilityState={{ selected: activePage === page }}
              key={page}
              onPress={() => setActivePage(page)}
              style={[
                styles.tabButton,
                activePage === page && styles.activeTabButton,
              ]}
            >
              <TabIcon active={activePage === page} page={page} />
              <Text
                style={[
                  styles.tabText,
                  activePage === page && styles.activeTabText,
                ]}
              >
                {page}
              </Text>
            </Pressable>
          ))}
        </View>
      </KeyboardAvoidingView>
      <Modal
        animationType="slide"
        onRequestClose={() => setSelectedRecommendedTrail(null)}
        presentationStyle="fullScreen"
        visible={selectedRecommendedTrail !== null}
      >
        <SafeAreaView style={styles.trailDetailScreen}>
          {selectedRecommendedTrail ? (
            <>
              <View style={styles.trailDetailNavigation}>
                <Pressable
                  accessibilityLabel="Close trail details"
                  accessibilityRole="button"
                  onPress={() => setSelectedRecommendedTrail(null)}
                  style={styles.trailDetailBackButton}
                >
                  <Text style={styles.trailDetailBackText}>‹  Back</Text>
                </Pressable>
                <Text style={styles.trailDetailNavigationTitle}>Trail details</Text>
                <View style={styles.trailDetailNavigationSpacer} />
              </View>
              <ScrollView
                contentContainerStyle={styles.trailDetailScrollContent}
                showsVerticalScrollIndicator={false}
              >
                <Image
                  accessibilityLabel={`Stock trail scenery for ${selectedRecommendedTrail.name}`}
                  source={selectedRecommendedTrail.image}
                  style={styles.trailDetailHeroImage}
                />
                <View style={styles.trailDetailContent}>
                  <View style={styles.trailModalHeader}>
                    <Text style={styles.trailModalTitle}>
                      {selectedRecommendedTrail.name}
                    </Text>
                    <Text style={styles.trailModalDifficulty}>
                      {selectedRecommendedTrail.difficulty}
                    </Text>
                  </View>
                  <Text style={styles.trailDetailImageCaption}>
                    {selectedRecommendedTrail.imageCredit}
                  </Text>
                  <View style={styles.trailModalDivider} />
                  <View style={styles.trailDetailRow}>
                    <Text style={styles.trailDetailLabel}>Distance</Text>
                    <Text style={styles.trailDetailValue}>
                      {selectedRecommendedTrail.length}
                    </Text>
                  </View>
                  <View style={styles.trailDetailRow}>
                    <Text style={styles.trailDetailLabel}>Elevation gain</Text>
                    <Text style={styles.trailDetailValue}>
                      {selectedRecommendedTrail.elevationGain}
                    </Text>
                  </View>
                  <View style={styles.trailDetailRow}>
                    <Text style={styles.trailDetailLabel}>Estimated time</Text>
                    <Text style={styles.trailDetailValue}>
                      {selectedRecommendedTrail.estimatedTime}
                    </Text>
                  </View>
                  <View style={styles.trailPathDetail}>
                    <Text style={styles.trailDetailLabel}>Path</Text>
                    <Text style={styles.trailPathValue}>
                      {selectedRecommendedTrail.path}
                    </Text>
                  </View>
                </View>
              </ScrollView>
            </>
          ) : null}
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    backgroundColor: '#F4F7F1',
    flex: 1,
  },
  loginCard: {
    alignSelf: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: '#D5DED5',
    borderRadius: 16,
    borderWidth: 1,
    maxWidth: 460,
    padding: 24,
    width: '100%',
  },
  loginDivider: {
    borderTopColor: '#D5DED5',
    borderTopWidth: 1,
    marginTop: 16,
  },
  loginGuestButton: {
    alignSelf: 'stretch',
    marginTop: 16,
  },
  authUnavailable: {
    color: '#53665A',
    fontSize: 14,
    lineHeight: 21,
    marginBottom: 8,
  },
  authLoading: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
  },
  authLoadingText: {
    color: '#53665A',
    fontSize: 14,
    marginTop: 12,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 36,
  },
  dashboardContent: {
    flexGrow: 1,
    paddingVertical: 36,
  },
  content: {
    alignSelf: 'center',
    maxWidth: 480,
    paddingHorizontal: 28,
    width: '100%',
  },
  brand: {
    color: '#3A684C',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginBottom: 20,
  },
  title: {
    color: '#183B2A',
    fontSize: 30,
    fontWeight: '700',
    marginBottom: 8,
  },
  subtitle: {
    color: '#53665A',
    fontSize: 16,
    marginBottom: 30,
  },
  featuredImage: {
    borderRadius: 12,
    height: 190,
    resizeMode: 'cover',
    width: '100%',
  },
  imageCaption: {
    color: '#53665A',
    fontSize: 12,
    marginTop: 6,
  },
  sectionTitle: {
    color: '#183B2A',
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 14,
    marginTop: 16,
  },
  showcase: {
    borderTopColor: '#D5DED5',
    borderTopWidth: 1,
    marginTop: 16,
    paddingTop: 10,
  },
  mapContainer: {
    borderColor: '#D5DED5',
    borderRadius: 10,
    borderWidth: 1,
    height: 280,
    overflow: 'hidden',
    position: 'relative',
  },
  mapCaption: {
    color: '#53665A',
    fontSize: 14,
    marginBottom: 18,
    marginTop: 8,
  },
  mapPinMarker: {
    alignItems: 'center',
    backgroundColor: '#286343',
    borderColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 3,
    height: 28,
    justifyContent: 'center',
    shadowColor: '#183B2A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3,
    width: 28,
  },
  draftMapPinMarker: {
    backgroundColor: '#D97706',
  },
  mapPinInner: {
    backgroundColor: '#FFFFFF',
    borderRadius: 4,
    height: 8,
    width: 8,
  },
  mapPinHelp: {
    color: '#53665A',
    fontSize: 14,
    marginBottom: 12,
    marginTop: 10,
  },
  pinVisibilityOptions: {
    flexDirection: 'row',
    marginBottom: 6,
  },
  pinVisibilityOption: {
    alignItems: 'center',
    borderColor: '#B9C8BC',
    borderRadius: 8,
    borderWidth: 1,
    marginRight: 8,
    minWidth: 92,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  pinVisibilityOptionSelected: {
    backgroundColor: '#E8F1EA',
    borderColor: '#286343',
  },
  pinVisibilityOptionText: {
    color: '#53665A',
    fontSize: 14,
    fontWeight: '600',
  },
  pinVisibilityOptionTextSelected: {
    color: '#183B2A',
  },
  pinVisibilityHelp: {
    color: '#53665A',
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 14,
  },
  mapPinDescriptionInput: {
    minHeight: 88,
    textAlignVertical: 'top',
  },
  mapPinPopup: {
    alignItems: 'flex-start',
    backgroundColor: '#FFFFFF',
    borderColor: '#D5DED5',
    borderRadius: 10,
    borderWidth: 1,
    bottom: 10,
    elevation: 5,
    flexDirection: 'row',
    left: 10,
    padding: 10,
    position: 'absolute',
    right: 10,
    shadowColor: '#183B2A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 5,
    zIndex: 2,
  },
  mapPinPopupPhoto: {
    borderRadius: 8,
    height: 72,
    resizeMode: 'cover',
    width: 72,
  },
  mapPinPopupContent: {
    flex: 1,
    marginLeft: 10,
    marginRight: 4,
  },
  mapPinPopupTitle: {
    color: '#183B2A',
    fontSize: 15,
    fontWeight: '700',
    paddingRight: 4,
  },
  mapPinVisibilityLabel: {
    color: '#286343',
    fontSize: 11,
    fontWeight: '600',
    marginTop: 3,
  },
  mapPinPopupDescription: {
    color: '#53665A',
    fontSize: 12,
    lineHeight: 16,
    marginTop: 3,
  },
  mapPinPopupAction: {
    alignSelf: 'flex-start',
    backgroundColor: '#E8F1EA',
    borderRadius: 6,
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  mapPinPopupActionText: {
    color: '#286343',
    fontSize: 12,
    fontWeight: '700',
  },
  mapPinPopupRemove: {
    alignSelf: 'flex-start',
    marginTop: 4,
  },
  mapPinPopupClose: {
    alignItems: 'center',
    height: 28,
    justifyContent: 'center',
    width: 28,
  },
  mapPinPopupCloseText: {
    color: '#53665A',
    fontSize: 14,
    fontWeight: '700',
  },
  emptyState: {
    color: '#53665A',
    fontSize: 14,
    marginTop: 16,
  },
  trailPhotoPreview: {
    borderRadius: 10,
    height: 220,
    marginBottom: 8,
    resizeMode: 'cover',
    width: '100%',
  },
  trailPhoto: {
    borderRadius: 8,
    height: 180,
    marginBottom: 10,
    resizeMode: 'cover',
    width: '100%',
  },
  trailCard: {
    backgroundColor: '#FFFFFF',
    borderColor: '#D5DED5',
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 12,
    padding: 16,
  },
  trailName: {
    color: '#183B2A',
    fontSize: 16,
    fontWeight: '700',
  },
  trailDescription: {
    color: '#53665A',
    fontSize: 14,
    marginTop: 6,
  },
  featureCard: {
    backgroundColor: '#FFFFFF',
    borderColor: '#D5DED5',
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 12,
    padding: 16,
  },
  trailViewButton: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderColor: '#286343',
    borderRadius: 8,
    borderWidth: 1,
    justifyContent: 'center',
    marginTop: 12,
    minHeight: 40,
    paddingHorizontal: 20,
  },
  trailViewButtonText: {
    color: '#286343',
    fontSize: 14,
    fontWeight: '600',
  },
  trailDetailScreen: {
    backgroundColor: '#F4F7F1',
    flex: 1,
  },
  trailDetailNavigation: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderBottomColor: '#D5DED5',
    borderBottomWidth: 1,
    flexDirection: 'row',
    minHeight: 54,
    paddingHorizontal: 16,
  },
  trailDetailBackButton: {
    justifyContent: 'center',
    minHeight: 44,
    width: 76,
  },
  trailDetailBackText: {
    color: '#286343',
    fontSize: 16,
    fontWeight: '600',
  },
  trailDetailNavigationTitle: {
    color: '#183B2A',
    flex: 1,
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  trailDetailNavigationSpacer: {
    width: 76,
  },
  trailDetailScrollContent: {
    paddingBottom: 32,
  },
  trailDetailHeroImage: {
    height: 250,
    resizeMode: 'cover',
    width: '100%',
  },
  trailDetailContent: {
    alignSelf: 'center',
    maxWidth: 560,
    padding: 24,
    width: '100%',
  },
  trailModalHeader: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  trailModalTitle: {
    color: '#183B2A',
    flex: 1,
    fontSize: 20,
    fontWeight: '700',
    marginRight: 12,
  },
  trailModalDifficulty: {
    backgroundColor: '#E8F0E8',
    borderRadius: 12,
    color: '#286343',
    fontSize: 13,
    fontWeight: '700',
    overflow: 'hidden',
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  trailModalDivider: {
    backgroundColor: '#D5DED5',
    height: 1,
    marginBottom: 14,
    marginTop: 16,
  },
  trailDetailRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  trailDetailLabel: {
    color: '#53665A',
    fontSize: 14,
    fontWeight: '600',
  },
  trailDetailValue: {
    color: '#183B2A',
    flexShrink: 1,
    fontSize: 14,
    marginLeft: 12,
    textAlign: 'right',
  },
  trailDetailImageCaption: {
    color: '#53665A',
    fontSize: 12,
    marginTop: 8,
  },
  trailPathDetail: {
    borderTopColor: '#E5EBE4',
    borderTopWidth: 1,
    gap: 6,
    paddingTop: 14,
  },
  trailPathValue: {
    color: '#183B2A',
    fontSize: 15,
    lineHeight: 22,
  },
  cardTitle: {
    color: '#183B2A',
    fontSize: 16,
    fontWeight: '700',
  },
  feedbackInput: {
    minHeight: 180,
    textAlignVertical: 'top',
  },
  tabBar: {
    backgroundColor: '#FFFFFF',
    borderTopColor: '#D5DED5',
    borderTopWidth: 1,
    flexDirection: 'row',
    paddingHorizontal: 8,
  },
  tabButton: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    minHeight: 64,
    paddingVertical: 6,
  },
  activeTabButton: {
    borderTopColor: '#286343',
    borderTopWidth: 3,
  },
  tabText: {
    color: '#53665A',
    fontSize: 13,
    fontWeight: '600',
  },
  activeTabText: {
    color: '#286343',
  },
  tabIcon: {
    height: 24,
    marginBottom: 3,
    position: 'relative',
    width: 24,
  },
  homeRoofLeft: {
    borderRadius: 2,
    height: 3,
    left: 3,
    position: 'absolute',
    top: 7,
    transform: [{ rotate: '-45deg' }],
    width: 13,
  },
  homeRoofRight: {
    borderRadius: 2,
    height: 3,
    position: 'absolute',
    right: 3,
    top: 7,
    transform: [{ rotate: '45deg' }],
    width: 13,
  },
  homeBody: {
    borderBottomWidth: 2,
    borderLeftWidth: 2,
    borderRightWidth: 2,
    borderTopWidth: 0,
    bottom: 1,
    height: 12,
    left: 5,
    position: 'absolute',
    width: 14,
  },
  homeDoor: {
    bottom: 0,
    height: 7,
    left: 4,
    position: 'absolute',
    width: 2,
  },
  mapIcon: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  mapFold: {
    alignItems: 'center',
    borderRadius: 3,
    borderWidth: 2,
    flexDirection: 'row',
    height: 18,
    justifyContent: 'space-evenly',
    width: 23,
  },
  mapFoldLine: {
    height: 14,
    width: 2,
  },
  tabIconBadge: {
    alignItems: 'center',
    borderRadius: 6,
    borderWidth: 1.5,
    height: 23,
    justifyContent: 'center',
    marginBottom: 4,
    width: 29,
  },
  tabIconBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  questionIconBadge: {
    borderRadius: 12,
    height: 23,
    width: 23,
  },
  questionIconText: {
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 19,
  },
  label: {
    color: '#263D30',
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 8,
  },
  input: {
    backgroundColor: '#FFFFFF',
    borderColor: '#D5DED5',
    borderRadius: 10,
    borderWidth: 1,
    color: '#183B2A',
    fontSize: 16,
    marginBottom: 20,
    minHeight: 52,
    paddingHorizontal: 14,
  },
  error: {
    color: '#A12A24',
    fontSize: 14,
    marginBottom: 16,
  },
  successMessage: {
    color: '#286343',
    fontSize: 14,
    marginTop: 10,
  },
  removeButton: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderColor: '#A12A24',
    borderRadius: 8,
    borderWidth: 1,
    justifyContent: 'center',
    marginTop: 12,
    minHeight: 40,
    paddingHorizontal: 16,
  },
  removeButtonText: {
    color: '#A12A24',
    fontSize: 14,
    fontWeight: '600',
  },
  primaryButton: {
    alignItems: 'center',
    backgroundColor: '#286343',
    borderRadius: 10,
    justifyContent: 'center',
    marginTop: 4,
    minHeight: 52,
  },
  disabledButton: {
    opacity: 0.7,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  modeButton: {
    alignItems: 'center',
    marginTop: 22,
    minHeight: 44,
    justifyContent: 'center',
  },
  modeButtonText: {
    color: '#286343',
    fontSize: 14,
    fontWeight: '600',
  },
  secondaryButton: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderColor: '#286343',
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
    marginTop: 12,
    minHeight: 48,
    paddingHorizontal: 22,
  },
  secondaryButtonText: {
    color: '#286343',
    fontSize: 15,
    fontWeight: '600',
  },
});
