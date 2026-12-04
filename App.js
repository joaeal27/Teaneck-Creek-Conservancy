import React, { useEffect, useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import { Camera, Map, Marker } from '@maplibre/maplibre-react-native';
import { openDatabaseAsync } from 'expo-sqlite';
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

const firebaseAuthEnabled = process.env.EXPO_PUBLIC_FIREBASE_ENABLED === 'true';
const firebaseAuthModule = firebaseAuthEnabled
  ? require('@react-native-firebase/auth')
  : null;
const firebaseAuth = firebaseAuthModule?.getAuth() ?? null;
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
  onRemovePin,
  children,
}) {
  return (
    <>
      <View style={styles.mapContainer}>
        <Map
          androidView="texture"
          mapStyle="https://tiles.openfreemap.org/styles/liberty"
          onPress={onMapPress}
        >
          <Camera
            centerCoordinate={[-74.0147, 40.8979]}
            zoomLevel={13}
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
        </Map>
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
              <Text numberOfLines={3} style={styles.mapPinPopupDescription}>
                {selectedPin.description}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => onRemovePin(selectedPin)}
                style={styles.mapPinPopupRemove}
              >
                <Text style={styles.removeButtonText}>Remove pin</Text>
              </Pressable>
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

function MapPinBuilder({
  draftCoordinate,
  pinTitle,
  pinDescription,
  pinPhoto,
  mapPinError,
  isSavingMapPin,
  onTitleChange,
  onDescriptionChange,
  onChoosePhoto,
  onSave,
}) {
  return (
    <>
      <Text style={styles.mapPinHelp}>
        {draftCoordinate
          ? 'Pin location selected. Add details below.'
          : 'Tap a location on the map to place a pin.'}
      </Text>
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
        disabled={
          isSavingMapPin ||
          !draftCoordinate ||
          !pinTitle.trim() ||
          !pinDescription.trim()
        }
        onPress={onSave}
        style={[
          styles.primaryButton,
          (isSavingMapPin ||
            !draftCoordinate ||
            !pinTitle.trim() ||
            !pinDescription.trim()) &&
            styles.disabledButton,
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

async function requestApi(path, options = {}, user = null) {
  const token =
    user && firebaseAuthModule
      ? await firebaseAuthModule.getIdToken(user)
      : null;
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  });
  const result = await response.json();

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
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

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
  return showcaseDatabase.getAllAsync(
    `SELECT id, title, description, photo_mime AS photoMime,
      photo_base64 AS photoBase64, longitude, latitude
     FROM map_pins ORDER BY id DESC`,
  );
}

async function addSQLiteMapPin(pin) {
  await initializeSQLiteShowcaseDatabase();
  await showcaseDatabase.runAsync(
    `INSERT INTO map_pins
      (title, description, photo_mime, photo_base64, longitude, latitude)
     VALUES (?, ?, ?, ?, ?, ?)`,
    pin.title,
    pin.description,
    pin.photoMime,
    pin.photoBase64,
    pin.longitude,
    pin.latitude,
  );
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
    'auth/invalid-credential': 'The email or password is incorrect.',
    'auth/invalid-email': 'Enter a valid email address.',
    'auth/network-request-failed': 'Network error. Check your connection and try again.',
    'auth/too-many-requests': 'Too many attempts. Please wait and try again.',
    'auth/user-not-found': 'No account was found for this email.',
    'auth/weak-password': 'Choose a stronger password.',
    'auth/wrong-password': 'The email or password is incorrect.',
  };

  return messages[code] ?? 'Authentication failed. Please try again.';
}

export default function App() {
  const [user, setUser] = useState(null);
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
  const [selectedMapPin, setSelectedMapPin] = useState(null);
  const [mapPinError, setMapPinError] = useState('');
  const [isSavingMapPin, setIsSavingMapPin] = useState(false);
  const [selectedRecommendedTrail, setSelectedRecommendedTrail] = useState(null);
  const [activePage, setActivePage] = useState('Home');
  const [feedbackText, setFeedbackText] = useState('');
  const [feedbackStatus, setFeedbackStatus] = useState('');

  useEffect(() => {
    let isCurrent = true;
    getSQLiteMapPins()
      .then((pins) => {
        if (isCurrent) setMapPins(pins);
      })
      .catch((error) => {
        if (isCurrent) setMapPinError(error.message);
      });
    return () => {
      isCurrent = false;
    };
  }, []);

  useEffect(() => {
    if (!firebaseAuthModule || !firebaseAuth) {
      return undefined;
    }

    return firebaseAuthModule.onAuthStateChanged(firebaseAuth, setUser);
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
      if (!firebaseAuthModule || !firebaseAuth) {
        throw new Error('Firebase authentication is disabled for this build.');
      }

      if (isCreatingAccount) {
        await firebaseAuthModule.createUserWithEmailAndPassword(
          firebaseAuth,
          trimmedEmail,
          password,
        );
      } else {
        await firebaseAuthModule.signInWithEmailAndPassword(
          firebaseAuth,
          trimmedEmail,
          password,
        );
      }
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
      if (!firebaseAuthModule || !firebaseAuth) {
        throw new Error('Firebase authentication is disabled for this build.');
      }

      await firebaseAuthModule.signOut(firebaseAuth);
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
    if (!draftPinCoordinate || !pinTitle.trim() || !pinDescription.trim()) {
      setMapPinError('Tap the map, then add a title and description.');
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
      });
      setMapPins(pins);
      setDraftPinCoordinate(null);
      setPinTitle('');
      setPinDescription('');
      setPinPhoto(null);
    } catch (error) {
      setMapPinError(error.message);
    } finally {
      setIsSavingMapPin(false);
    }
  }

  async function handleRemoveMapPin(pin) {
    try {
      const pins = await removeSQLiteMapPin(pin.id);
      setMapPins(pins);
      setSelectedMapPin(null);
      setMapPinError('');
    } catch (error) {
      setMapPinError(error.message);
    }
  }

  function confirmRemoveMapPin(pin) {
    Alert.alert(
      'Remove map pin?',
      `Remove "${pin.title}" from this device?`,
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

  const pages = ['Home', 'Map', 'AI', 'Feedback'];

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.dashboardContent}
          keyboardShouldPersistTaps="handled"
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
                ) : null}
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
                  pins={mapPins}
                  selectedPin={selectedMapPin}
                >
                  <MapPinBuilder
                    draftCoordinate={draftPinCoordinate}
                    isSavingMapPin={isSavingMapPin}
                    mapPinError={mapPinError}
                    onChoosePhoto={handleChooseMapPinPhoto}
                    onDescriptionChange={setPinDescription}
                    onSave={handleSaveMapPin}
                    onTitleChange={setPinTitle}
                    pinDescription={pinDescription}
                    pinPhoto={pinPhoto}
                    pinTitle={pinTitle}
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
                    sightings: 'Wood ducks, red-winged blackbirds, and turtles',
                  },
                  {
                    name: 'Forest Ridge Trail',
                    length: '2.4 miles',
                    difficulty: 'Moderate',
                    elevationGain: '65 ft',
                    estimatedTime: '1 hr 15 min',
                    path: 'Rolling terrain with a gradual uphill ridge section.',
                    sightings: 'Woodpeckers, deer, and seasonal wildflowers',
                  },
                  {
                    name: 'Wetland Boardwalk',
                    length: '0.8 miles',
                    difficulty: 'Easy',
                    elevationGain: '10 ft',
                    estimatedTime: '25 min',
                    path: 'Flat boardwalk with a short, level approach.',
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
                  multiline
                  onChangeText={(text) => {
                    setFeedbackText(text);
                    setFeedbackStatus('');
                  }}
                  placeholder="Describe the issue or share your feedback..."
                  placeholderTextColor="#7B8A7F"
                  style={[styles.input, styles.feedbackInput]}
                  value={feedbackText}
                />
                <Pressable
                  accessibilityRole="button"
                  disabled={!feedbackText.trim()}
                  onPress={() => {
                    setFeedbackStatus('Thank you. Your feedback has been recorded.');
                    setFeedbackText('');
                  }}
                  style={[
                    styles.primaryButton,
                    !feedbackText.trim() && styles.disabledButton,
                  ]}
                >
                  <Text style={styles.primaryButtonText}>Submit feedback</Text>
                </Pressable>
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
              accessibilityState={{ selected: activePage === page }}
              key={page}
              onPress={() => setActivePage(page)}
              style={[
                styles.tabButton,
                activePage === page && styles.activeTabButton,
              ]}
            >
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
        animationType="fade"
        onRequestClose={() => setSelectedRecommendedTrail(null)}
        transparent
        visible={selectedRecommendedTrail !== null}
      >
        <View style={styles.trailModalBackdrop}>
          <Pressable
            accessibilityLabel="Close trail details"
            accessibilityRole="button"
            onPress={() => setSelectedRecommendedTrail(null)}
            style={styles.trailModalDismissArea}
          />
          {selectedRecommendedTrail ? (
            <View
              accessibilityViewIsModal
              style={styles.trailModal}
            >
              <View style={styles.trailModalHeader}>
                <Text style={styles.trailModalTitle}>
                  {selectedRecommendedTrail.name}
                </Text>
                <Text style={styles.trailModalDifficulty}>
                  {selectedRecommendedTrail.difficulty}
                </Text>
              </View>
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
                <Text style={styles.trailDetailValue}>
                  {selectedRecommendedTrail.path}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                onPress={() => setSelectedRecommendedTrail(null)}
                style={styles.trailModalCloseButton}
              >
                <Text style={styles.trailModalCloseButtonText}>Close</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    backgroundColor: '#F4F7F1',
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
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
  mapPinPopupDescription: {
    color: '#53665A',
    fontSize: 12,
    lineHeight: 16,
    marginTop: 3,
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
  trailModalBackdrop: {
    alignItems: 'center',
    backgroundColor: 'rgba(24, 59, 42, 0.45)',
    flex: 1,
    justifyContent: 'center',
    padding: 24,
  },
  trailModalDismissArea: {
    ...StyleSheet.absoluteFillObject,
  },
  trailModal: {
    backgroundColor: '#FFFFFF',
    borderColor: '#D5DED5',
    borderRadius: 14,
    borderWidth: 1,
    elevation: 8,
    maxWidth: 420,
    padding: 22,
    shadowColor: '#183B2A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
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
  trailPathDetail: {
    borderTopColor: '#E5EBE4',
    borderTopWidth: 1,
    gap: 6,
    paddingTop: 14,
  },
  trailModalCloseButton: {
    alignItems: 'center',
    backgroundColor: '#286343',
    borderRadius: 10,
    justifyContent: 'center',
    marginTop: 20,
    minHeight: 48,
  },
  trailModalCloseButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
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
