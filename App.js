import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import {
  Camera,
  GeoJSONSource,
  Layer,
  Map as MapLibreMap,
  Marker,
  RasterSource,
} from '@maplibre/maplibre-react-native';
import { openDatabaseAsync } from 'expo-sqlite';
import {
  createUserWithEmailAndPassword,
  getIdToken,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import {
  Alert,
  ActivityIndicator as NativeActivityIndicator,
  Image as NativeImage,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable as NativePressable,
  SafeAreaView as NativeSafeAreaView,
  ScrollView,
  StyleSheet,
  StatusBar,
  Switch,
  Text as NativeText,
  TextInput as NativeTextInput,
  View as NativeView,
} from 'react-native';
import length from '@turf/length';
import { firebaseAuth } from './firebaseClient';
import { tccOfflineMapStyle, tccSatelliteTileUrl } from './parkMapData';
import tccOfflineBasemap from './assets/tcc-offline-basemap.json';
import {
  APP_SUPPORTED_LANGUAGES,
  translateAppText,
} from './appLocalization';

const AppSettingsContext = createContext({ darkMode: false, language: 'en' });
const APP_SETTINGS_STORAGE_KEY = '@tcc/app-settings';

function getColorLuminance(color) {
  const match = /^#([0-9a-f]{6})$/i.exec(color);
  if (!match) return null;

  const channels = [0, 2, 4].map((offset) =>
    Number.parseInt(match[1].slice(offset, offset + 2), 16) / 255,
  );
  const linearChannels = channels.map((channel) =>
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  );
  return (
    0.2126 * linearChannels[0] +
    0.7152 * linearChannels[1] +
    0.0722 * linearChannels[2]
  );
}

function lightenColor(color, amount) {
  const match = /^#([0-9a-f]{6})$/i.exec(color);
  if (!match) return color;

  const channels = [0, 2, 4].map((offset) =>
    Number.parseInt(match[1].slice(offset, offset + 2), 16),
  );
  return `#${channels
    .map((channel) =>
      Math.round(channel + (255 - channel) * amount)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

function applyDarkStyle(style, darkMode) {
  if (!darkMode) return style;
  if (typeof style === 'function') {
    return (...args) => applyDarkStyle(style(...args), darkMode);
  }

  const flattenedStyle = StyleSheet.flatten(style);
  if (!flattenedStyle) return style;

  return Object.fromEntries(
    Object.entries(flattenedStyle).map(([property, value]) => {
      if (typeof value !== 'string' || !value.startsWith('#')) {
        return [property, value];
      }

      const luminance = getColorLuminance(value);
      if (property === 'backgroundColor') {
        if (value.toUpperCase() === '#286343') return [property, '#397A53'];
        if (luminance !== null && luminance >= 0.78) {
          return [property, '#1A281F'];
        }
        if (luminance !== null && luminance >= 0.62) {
          return [property, '#26372B'];
        }
      }

      if (
        property.toLowerCase().includes('border') &&
        property.toLowerCase().endsWith('color') &&
        luminance !== null &&
        luminance >= 0.35
      ) {
        return [property, '#394A3F'];
      }
      if (
        property.toLowerCase().includes('border') &&
        value.toUpperCase() === '#286343'
      ) {
        return [property, '#8BC89D'];
      }

      if (property === 'color' && luminance !== null && luminance < 0.38) {
        return [property, lightenColor(value, 0.78)];
      }

      if (property === 'color' && luminance !== null && luminance < 0.58) {
        return [property, lightenColor(value, 0.5)];
      }

      return [property, value];
    }),
  );
}

function translateChildren(children, language) {
  return React.Children.map(children, (child) =>
    typeof child === 'string' ? translateAppText(child, language) : child,
  );
}

function View({ style, accessibilityLabel, accessibilityHint, ...props }) {
  const { darkMode, language } = useContext(AppSettingsContext);
  return (
    <NativeView
      {...props}
      accessibilityHint={
        accessibilityHint
          ? translateAppText(accessibilityHint, language)
          : accessibilityHint
      }
      accessibilityLabel={
        accessibilityLabel
          ? translateAppText(accessibilityLabel, language)
          : accessibilityLabel
      }
      style={applyDarkStyle(style, darkMode)}
    />
  );
}

function SafeAreaView({ style, ...props }) {
  const { darkMode } = useContext(AppSettingsContext);
  return <NativeSafeAreaView {...props} style={applyDarkStyle(style, darkMode)} />;
}

function AppStatusBar() {
  const { darkMode } = useContext(AppSettingsContext);
  return (
    <StatusBar
      backgroundColor={darkMode ? '#1A281F' : '#F4F7F1'}
      barStyle={darkMode ? 'light-content' : 'dark-content'}
    />
  );
}

function ActivityIndicator({ color, ...props }) {
  const { darkMode } = useContext(AppSettingsContext);
  const indicatorColor =
    darkMode && typeof color === 'string' && color.toUpperCase() === '#286343'
      ? '#8BC89D'
      : color;
  return <NativeActivityIndicator {...props} color={indicatorColor} />;
}

function Image({ accessibilityLabel, style, ...props }) {
  const { darkMode, language } = useContext(AppSettingsContext);
  return (
    <NativeImage
      {...props}
      accessibilityLabel={
        accessibilityLabel
          ? translateAppText(accessibilityLabel, language)
          : accessibilityLabel
      }
      style={applyDarkStyle(style, darkMode)}
    />
  );
}

function Text({ children, style, accessibilityLabel, accessibilityHint, ...props }) {
  const { darkMode, language } = useContext(AppSettingsContext);
  return (
    <NativeText
      {...props}
      accessibilityHint={
        accessibilityHint
          ? translateAppText(accessibilityHint, language)
          : accessibilityHint
      }
      accessibilityLabel={
        accessibilityLabel
          ? translateAppText(accessibilityLabel, language)
          : accessibilityLabel
      }
      style={applyDarkStyle(style, darkMode)}
    >
      {translateChildren(children, language)}
    </NativeText>
  );
}

function TextInput({
  style,
  placeholder,
  placeholderTextColor,
  accessibilityLabel,
  accessibilityHint,
  ...props
}) {
  const { darkMode, language } = useContext(AppSettingsContext);
  return (
    <NativeTextInput
      {...props}
      accessibilityHint={
        accessibilityHint
          ? translateAppText(accessibilityHint, language)
          : accessibilityHint
      }
      accessibilityLabel={
        accessibilityLabel
          ? translateAppText(accessibilityLabel, language)
          : accessibilityLabel
      }
      placeholder={
        placeholder ? translateAppText(placeholder, language) : placeholder
      }
      placeholderTextColor={
        darkMode && placeholderTextColor
          ? lightenColor(placeholderTextColor, 0.35)
          : placeholderTextColor
      }
      style={applyDarkStyle(style, darkMode)}
    />
  );
}

function Pressable({
  style,
  accessibilityLabel,
  accessibilityHint,
  ...props
}) {
  const { darkMode, language } = useContext(AppSettingsContext);
  return (
    <NativePressable
      {...props}
      accessibilityHint={
        accessibilityHint
          ? translateAppText(accessibilityHint, language)
          : accessibilityHint
      }
      accessibilityLabel={
        accessibilityLabel
          ? translateAppText(accessibilityLabel, language)
          : accessibilityLabel
      }
      style={applyDarkStyle(style, darkMode)}
    />
  );
}

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000';
const DISPLAY_ADMIN_EMAILS = new Set(
  (process.env.EXPO_PUBLIC_ADMIN_USER_EMAILS ?? '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean),
);
const TCC_MAP_BOUNDS = [-74.0135, 40.8718, -74.0063, 40.8766];
const MIN_TCC_MAP_ZOOM = 15.2;
const MAX_TCC_MAP_ZOOM = 19;
const INITIAL_TCC_MAP_ZOOM = 16;
const TCC_MAP_COLORS = {
  light: {
    background: '#EEF0DF',
    woodland: '#DCE8CE',
    wetland: '#C2D9CA',
    landuse: '#E7E5D4',
    parks: '#C9DDB8',
    parking: '#E5E0D3',
    water: '#A9CDD0',
    building: '#D7D1C2',
    buildingOutline: '#B4AA96',
    roadCasing: '#FFF9E9',
    roads: '#B6A989',
    pathCasing: '#FFF9E9',
    paths: '#8C7656',
    streams: '#8CBCC1',
    parkFill: '#7EAB72',
    parkOutline: '#286343',
    trailCasing: '#FFFFFF',
  },
  dark: {
    background: '#1A281F',
    woodland: '#334633',
    wetland: '#2A4139',
    landuse: '#38382F',
    parks: '#354531',
    parking: '#3B382F',
    water: '#28454A',
    building: '#3E3D36',
    buildingOutline: '#5B574A',
    roadCasing: '#1A281F',
    roads: '#82785C',
    pathCasing: '#1A281F',
    paths: '#A89270',
    streams: '#6EADB2',
    parkFill: '#35593C',
    parkOutline: '#8BC89D',
    trailCasing: '#202820',
  },
};
const TCC_MAP_BOUNDARY_RING = [
  [TCC_MAP_BOUNDS[0], TCC_MAP_BOUNDS[1]],
  [TCC_MAP_BOUNDS[0], TCC_MAP_BOUNDS[3]],
  [TCC_MAP_BOUNDS[2], TCC_MAP_BOUNDS[3]],
  [TCC_MAP_BOUNDS[2], TCC_MAP_BOUNDS[1]],
  [TCC_MAP_BOUNDS[0], TCC_MAP_BOUNDS[1]],
];
const TCC_PARK_BOUNDARY = {
  type: 'Feature',
  properties: { name: 'Approximate Teaneck Creek Park boundary' },
  geometry: {
    type: 'Polygon',
    coordinates: [[
      [-74.0124, 40.8759],
      [-74.0112, 40.8762],
      [-74.0092, 40.8763],
      [-74.0075, 40.8757],
      [-74.0069, 40.8748],
      [-74.0069, 40.874],
      [-74.0075, 40.8732],
      [-74.0086, 40.8725],
      [-74.01, 40.8721],
      [-74.0113, 40.8723],
      [-74.0121, 40.8731],
      [-74.0127, 40.8743],
      [-74.0129, 40.875],
      [-74.0124, 40.8759],
    ]],
  },
};
const TCC_PARK_MASK = {
  type: 'Feature',
  properties: {},
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [-74.04, 40.84],
        [-73.98, 40.84],
        [-73.98, 40.91],
        [-74.04, 40.91],
        [-74.04, 40.84],
      ],
      TCC_MAP_BOUNDARY_RING,
    ],
  },
};
const TCC_TRAILS = [
  {
    id: 'red',
    name: 'Red Trail',
    color: '#C82036',
    coordinates: [
      [-74.0126, 40.8747],
      [-74.0118, 40.8748],
      [-74.0112, 40.8752],
      [-74.0105, 40.875],
      [-74.0103, 40.8745],
      [-74.0108, 40.874],
      [-74.0103, 40.8737],
      [-74.0097, 40.8731],
      [-74.0085, 40.8729],
      [-74.0078, 40.8732],
      [-74.0072, 40.8738],
      [-74.0073, 40.8744],
      [-74.0077, 40.8747],
    ],
  },
  {
    id: 'blue',
    name: 'Blue Trail',
    color: '#245B70',
    coordinates: [
      [-74.0114, 40.8741],
      [-74.011, 40.8754],
      [-74.0102, 40.8758],
      [-74.0092, 40.8759],
      [-74.0083, 40.8758],
      [-74.0075, 40.8753],
      [-74.0072, 40.8747],
      [-74.007, 40.874],
    ],
  },
  {
    id: 'green',
    name: 'Green Trail',
    color: '#187044',
    coordinates: [
      [-74.0125, 40.8745],
      [-74.0115, 40.8745],
      [-74.0109, 40.874],
      [-74.0113, 40.8735],
      [-74.0107, 40.8731],
      [-74.01, 40.873],
      [-74.0092, 40.8728],
      [-74.0085, 40.8729],
      [-74.008, 40.8732],
    ],
  },
  {
    id: 'seasonal',
    name: 'Seasonal Trail',
    color: '#A3B64D',
    coordinates: [
      [-74.011, 40.8739],
      [-74.0103, 40.8739],
      [-74.0097, 40.8737],
      [-74.0094, 40.8733],
      [-74.0099, 40.873],
      [-74.0107, 40.8731],
      [-74.011, 40.8739],
    ],
  },
].map((trail) => ({
  ...trail,
  type: 'Feature',
  properties: { name: trail.name, color: trail.color },
  geometry: { type: 'LineString', coordinates: trail.coordinates },
}));
const TCC_PARK_PLACES = [
  {
    id: 'puffin-entrance',
    label: 'Puffin Way Entrance',
    icon: '🚪',
    coordinates: [-74.011431, 40.874082],
  },
  {
    id: 'fycke-entrance',
    label: 'Fycke Lane Entrance',
    icon: '🚪',
    coordinates: [-74.00695, 40.87455],
  },
  {
    id: 'butterfly-garden',
    label: 'BCAS Butterfly Garden',
    icon: '🌼',
    coordinates: [-74.0117, 40.8745],
  },
  {
    id: 'memorial-statue',
    label: 'Perry Rosenstein Memorial Statue',
    icon: '🗿',
    coordinates: [-74.0119, 40.875],
  },
  {
    id: 'stormwater-cascades',
    label: 'Green Stormwater Cascades',
    icon: '💧',
    coordinates: [-74.0113, 40.8755],
  },
  {
    id: 'native-plant-garden',
    label: 'Dr. Ben Burton Native Plant Garden',
    icon: '🌿',
    coordinates: [-74.011253, 40.8735353],
  },
  {
    id: 'founders-tree',
    label: "Founder's Tree",
    icon: '🌳',
    coordinates: [-74.0105, 40.8743],
  },
  {
    id: 'frog-compass',
    label: 'Frog Compass',
    icon: '🐸',
    coordinates: [-74.0119, 40.8742],
  },
  {
    id: 'hawk-hill',
    label: 'Hawk Hill',
    icon: '🦅',
    coordinates: [-74.012, 40.8738],
  },
  {
    id: 'woodland-peace-garden',
    label: 'Woodland Peace Garden',
    icon: '🌿',
    coordinates: [-74.0112, 40.8734],
  },
  {
    id: 'stormwater-pools',
    label: 'Green Stormwater Pools',
    icon: '💧',
    coordinates: [-74.008, 40.8758],
  },
  {
    id: 'dragonfly-pond',
    label: 'Dragonfly Pond',
    icon: '💧',
    coordinates: [-74.0089444, 40.8743843],
  },
  {
    id: 'peace-labyrinth',
    label: 'Lenape Turtle Peace Labyrinth',
    icon: '🪨',
    coordinates: [-74.0091959, 40.8736168],
  },
  {
    id: 'five-pipes',
    label: 'Five Pipes',
    icon: '🪨',
    coordinates: [-74.007534, 40.8749753],
  },
  {
    id: 'turtle-pond',
    label: 'Turtle Pond',
    icon: '💧',
    coordinates: [-74.0101, 40.8727],
  },
  {
    id: 'mallard-marsh',
    label: 'Mallard Marsh',
    icon: '💧',
    coordinates: [-74.0077, 40.8742],
  },
  {
    id: 'egret-bench',
    label: 'Egret Bench',
    icon: '🪑',
    coordinates: [-74.00695, 40.8747],
  },
  {
    id: 'fycke-bridge',
    label: 'Fycke Lane Bridge',
    icon: '🌉',
    coordinates: [-74.0071, 40.8739],
  },
  {
    id: 'outdoor-classroom',
    label: 'Outdoor Classroom and Wetland Garden',
    icon: '🌱',
    coordinates: [-74.0071, 40.8742],
  },
  {
    id: 'migration-mileposts',
    label: 'Migration Mileposts',
    icon: '🪶',
    coordinates: [-74.0105, 40.8747],
  },
  {
    id: 'reflection-mosaic',
    label: 'Reflections Mosaic',
    icon: '🎨',
    coordinates: [-74.0078, 40.8752],
  },
  {
    id: 'stormwater-canyon',
    label: 'Stormwater Canyon',
    icon: '💧',
    coordinates: [-74.0117381, 40.8736168],
  },
  {
    id: 'boardwalk',
    label: 'Boardwalk along historic trolley route',
    icon: '🌉',
    coordinates: [-74.009663, 40.8738545],
  },
  {
    id: 'heritage-culvert',
    label: 'Heritage Pointe Culvert',
    icon: '🌉',
    coordinates: [-74.0071747, 40.8750772],
  },
  {
    id: 'five-pipes-culvert',
    label: 'Cottonwood Forest Culvert',
    icon: '🌉',
    coordinates: [-74.0079293, 40.8731956],
  },
];
const PIN_DATE_FILTERS = [
  { id: 'all', label: 'All dates' },
  { id: '24-hours', label: 'Past day' },
  { id: '7-days', label: 'Past week' },
  { id: '30-days', label: 'Past month' },
  { id: 'older', label: 'Older' },
];
const PIN_IMAGE_FILTERS = [
  { id: 'all', label: 'Any image' },
  { id: 'with-image', label: 'With image' },
  { id: 'without-image', label: 'No image' },
];
const DAY_IN_MILLISECONDS = 24 * 60 * 60 * 1000;
const SAMPLE_PLANT_HEIGHTS = [
  { day: 1, height: 0.12 },
  { day: 2, height: 0.17 },
  { day: 3, height: 0.23 },
  { day: 4, height: 0.29 },
  { day: 5, height: 0.36 },
  { day: 6, height: 0.43 },
  { day: 7, height: 0.51 },
];
const PLANT_HEIGHT_TICKS = [0.7, 0.6, 0.5, 0.4, 0.3, 0.2, 0.1];

function isWithinTccPark(longitude, latitude) {
  const ring = TCC_PARK_BOUNDARY.geometry.coordinates[0];
  let isInside = false;

  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    const crossesLatitude = (yi > latitude) !== (yj > latitude);
    const crossesLongitude =
      longitude < ((xj - xi) * (latitude - yi)) / (yj - yi) + xi;
    if (crossesLatitude && crossesLongitude) {
      isInside = !isInside;
    }
  }

  return isInside;
}

function distanceBetweenCoordinatesMeters(first, second) {
  const averageLatitudeRadians = ((first[1] + second[1]) / 2) * (Math.PI / 180);
  const latitudeMeters = (first[1] - second[1]) * 111320;
  const longitudeMeters =
    (first[0] - second[0]) * 111320 * Math.cos(averageLatitudeRadians);
  return Math.hypot(latitudeMeters, longitudeMeters);
}

function getMapPinCreatedAt(pin) {
  if (typeof pin.createdAt !== 'string' || !pin.createdAt.trim()) {
    return null;
  }

  const dateValue = /^\d{4}-\d{2}-\d{2} \d{2}:/.test(pin.createdAt)
    ? `${pin.createdAt.replace(' ', 'T')}Z`
    : pin.createdAt;
  const date = new Date(dateValue);
  return Number.isNaN(date.getTime()) ? null : date;
}

function isPinInDateFilter(pin, filter, now = Date.now()) {
  if (filter === 'all') {
    return true;
  }

  const createdAt = getMapPinCreatedAt(pin);
  if (!createdAt) {
    return false;
  }

  const age = now - createdAt.getTime();
  if (age < 0) {
    return false;
  }
  if (filter === 'older') {
    return age > 30 * DAY_IN_MILLISECONDS;
  }

  const filterDurations = {
    '24-hours': DAY_IN_MILLISECONDS,
    '7-days': 7 * DAY_IN_MILLISECONDS,
    '30-days': 30 * DAY_IN_MILLISECONDS,
  };
  return age <= filterDurations[filter];
}

function isPinInImageFilter(pin, filter) {
  if (filter === 'all') {
    return true;
  }

  const hasImage = typeof pin.photoBase64 === 'string' && pin.photoBase64.length > 0;
  return filter === 'with-image' ? hasImage : !hasImage;
}

function formatMapPinCreatedAt(pin) {
  const createdAt = getMapPinCreatedAt(pin);
  return createdAt
    ? new Intl.DateTimeFormat(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      }).format(createdAt)
    : null;
}

const approximateRedTrailLengthKm = length(
  TCC_TRAILS[0],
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
  editingPinId,
  editPinTitle,
  editPinDescription,
  editPinPhoto,
  onEditPin,
  onCancelEditPin,
  onSavePinEdit,
  onEditPinTitleChange,
  onEditPinDescriptionChange,
  onChooseEditPhoto,
  onRemoveEditPhoto,
  mapPinError,
  updatingPinId,
  children,
}) {
  const { darkMode, language } = useContext(AppSettingsContext);
  const mapColors = darkMode ? TCC_MAP_COLORS.dark : TCC_MAP_COLORS.light;
  const mapStyle = darkMode
    ? {
        ...tccOfflineMapStyle,
        layers: tccOfflineMapStyle.layers.map((layer) => ({
          ...layer,
          paint: {
            ...layer.paint,
            'background-color': mapColors.background,
          },
        })),
      }
    : tccOfflineMapStyle;
  const [selectedPlace, setSelectedPlace] = useState(null);
  const [pinDateFilter, setPinDateFilter] = useState('all');
  const [pinImageFilter, setPinImageFilter] = useState('all');
  const [isSatelliteView, setIsSatelliteView] = useState(false);
  const [mapZoom, setMapZoom] = useState(INITIAL_TCC_MAP_ZOOM);
  const [userLocation, setUserLocation] = useState(null);
  const [isTrackingUserLocation, setIsTrackingUserLocation] = useState(false);
  const [isRequestingLocationPermission, setIsRequestingLocationPermission] =
    useState(false);
  const [locationError, setLocationError] = useState('');
  const cameraRef = useRef(null);
  const mapZoomRef = useRef(INITIAL_TCC_MAP_ZOOM);
  const pinsWithinPark = pins.filter((pin) =>
    isWithinTccPark(pin.longitude, pin.latitude),
  );
  const visiblePins = pinsWithinPark.filter((pin) =>
    isPinInDateFilter(pin, pinDateFilter) &&
    isPinInImageFilter(pin, pinImageFilter),
  );
  const isEditingSelectedPin = selectedPin && editingPinId === selectedPin.id;
  const selectedPinAddedDate = selectedPin
    ? formatMapPinCreatedAt(selectedPin)
    : null;
  const popupPhotoBase64 = isEditingSelectedPin
    ? editPinPhoto?.base64
    : selectedPin?.photoBase64;
  const popupPhotoMime = isEditingSelectedPin
    ? editPinPhoto?.mimeType
    : selectedPin?.photoMime;

  useEffect(() => {
    if (!isTrackingUserLocation) return undefined;

    let isCurrent = true;
    let locationSubscription;

    async function startLocationUpdates() {
      try {
        const currentPosition = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        if (!isCurrent) return;

        const coordinates = [
          currentPosition.coords.longitude,
          currentPosition.coords.latitude,
        ];
        setUserLocation(coordinates);
        cameraRef.current?.easeTo({ center: coordinates, duration: 500 });
        locationSubscription = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.Balanced,
            distanceInterval: 5,
            timeInterval: 2000,
          },
          (position) => {
            if (isCurrent) {
              setUserLocation([
                position.coords.longitude,
                position.coords.latitude,
              ]);
            }
          },
          (error) => {
            if (!isCurrent) return;
            setLocationError(`Unable to get your location: ${error.message}`);
            setUserLocation(null);
            setIsTrackingUserLocation(false);
          },
        );
        if (!isCurrent) locationSubscription.remove();
      } catch (error) {
        if (!isCurrent) return;
        setLocationError(`Unable to get your location: ${error.message}`);
        setUserLocation(null);
        setIsTrackingUserLocation(false);
      }
    }

    startLocationUpdates();
    return () => {
      isCurrent = false;
      locationSubscription?.remove();
    };
  }, [isTrackingUserLocation]);

  async function handleToggleUserLocation() {
    if (isTrackingUserLocation) {
      setIsTrackingUserLocation(false);
      setUserLocation(null);
      setLocationError('');
      return;
    }
    if (isRequestingLocationPermission) return;

    setLocationError('');
    setIsRequestingLocationPermission(true);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        setLocationError('Location permission is needed to show your position.');
        return;
      }
      setIsTrackingUserLocation(true);
    } catch (error) {
      setLocationError(
        `Unable to request location permission: ${error.message}`,
      );
    } finally {
      setIsRequestingLocationPermission(false);
    }
  }

  function handleMapTap(event) {
    const coordinate = event?.nativeEvent?.lngLat ?? event?.lngLat;
    if (coordinate) {
      const markers = [
        ...TCC_PARK_PLACES.map((place) => ({
          type: 'place',
          coordinate: place.coordinates,
          place,
        })),
        ...visiblePins
          .map((pin) => ({
            type: 'pin',
            coordinate: [pin.longitude, pin.latitude],
            pin,
          })),
      ];
      const nearestMarker = markers.reduce(
        (closest, marker) => {
          const distance = distanceBetweenCoordinatesMeters(
            coordinate,
            marker.coordinate,
          );
          return distance < closest.distance
            ? { marker, distance }
            : closest;
        },
        { marker: null, distance: Number.POSITIVE_INFINITY },
      );

      if (nearestMarker.distance <= 18) {
        setSelectedPlace(null);
        if (nearestMarker.marker.type === 'place') {
          setSelectedPlace(nearestMarker.marker.place);
          onDismissPin();
        } else {
          onPinPress(nearestMarker.marker.pin);
        }
        return;
      }
    }

    setSelectedPlace(null);
    onMapPress(event);
  }

  function handleZoom(delta) {
    const nextZoom = Math.max(
      MIN_TCC_MAP_ZOOM,
      Math.min(MAX_TCC_MAP_ZOOM, mapZoomRef.current + delta),
    );
    if (nextZoom === mapZoomRef.current) {
      return;
    }

    mapZoomRef.current = nextZoom;
    setMapZoom(nextZoom);
    cameraRef.current?.zoomTo(nextZoom, { duration: 250 });
  }

  function handleMapBoundaryChange(event) {
    const region = event?.nativeEvent;
    const visibleBounds = region?.bounds;
    const center = region?.center;
    if (
      !Array.isArray(visibleBounds) ||
      visibleBounds.length !== 4 ||
      !visibleBounds.every((coordinate) => Number.isFinite(coordinate)) ||
      !Array.isArray(center) ||
      center.length !== 2 ||
      !center.every((coordinate) => Number.isFinite(coordinate)) ||
      typeof region.zoom !== 'number'
    ) {
      return;
    }

    const [west, south, east, north] = visibleBounds;
    const [minLongitude, minLatitude, maxLongitude, maxLatitude] = TCC_MAP_BOUNDS;
    const zoomFactor = Math.max(
      1,
      (east - west) / (maxLongitude - minLongitude),
      (north - south) / (maxLatitude - minLatitude),
    );
    const halfLongitudeSpan = (east - west) / (2 * zoomFactor);
    const halfLatitudeSpan = (north - south) / (2 * zoomFactor);
    const correctedCenter = [
      Math.max(
        minLongitude + halfLongitudeSpan,
        Math.min(maxLongitude - halfLongitudeSpan, center[0]),
      ),
      Math.max(
        minLatitude + halfLatitudeSpan,
        Math.min(maxLatitude - halfLatitudeSpan, center[1]),
      ),
    ];
    const isOutsideBounds =
      west < minLongitude - 1e-6 ||
      south < minLatitude - 1e-6 ||
      east > maxLongitude + 1e-6 ||
      north > maxLatitude + 1e-6;

    if (isOutsideBounds) {
      cameraRef.current?.jumpTo({
        bearing: 0,
        center: correctedCenter,
        pitch: 0,
        zoom: region.zoom + Math.log2(zoomFactor),
      });
    }
  }

  function handleRegionDidChange(event) {
    handleMapBoundaryChange(event);
    const region = event?.nativeEvent;
    const nextZoom = region?.zoom;
    if (typeof nextZoom === 'number') {
      mapZoomRef.current = nextZoom;
      setMapZoom(nextZoom);
    }
  }

  return (
    <>
      <View style={styles.mapContainer}>
        <MapLibreMap
          androidView="texture"
          attribution
          mapStyle={mapStyle}
          onPress={handleMapTap}
          onRegionIsChanging={handleMapBoundaryChange}
          onRegionDidChange={handleRegionDidChange}
        >
          <Camera
            ref={cameraRef}
            initialViewState={{
              center: [-74.0099, 40.8742],
              zoom: INITIAL_TCC_MAP_ZOOM,
            }}
            maxBounds={TCC_MAP_BOUNDS}
            maxZoom={MAX_TCC_MAP_ZOOM}
            minZoom={MIN_TCC_MAP_ZOOM}
          />
          <GeoJSONSource
            key="tcc-offline-basemap"
            id="tcc-offline-basemap"
            data={tccOfflineBasemap}
          >
            <Layer
              key="tcc-offline-woodland"
              id="tcc-offline-woodland"
              type="fill"
              filter={['==', ['get', 'kind'], 'woodland']}
              paint={{ 'fill-color': mapColors.woodland, 'fill-opacity': 0.9 }}
            />
            <Layer
              key="tcc-offline-wetland"
              id="tcc-offline-wetland"
              type="fill"
              filter={['==', ['get', 'kind'], 'wetland']}
              paint={{ 'fill-color': mapColors.wetland, 'fill-opacity': 0.85 }}
            />
            <Layer
              key="tcc-offline-landuse"
              id="tcc-offline-landuse"
              type="fill"
              filter={['==', ['get', 'kind'], 'landuse']}
              paint={{ 'fill-color': mapColors.landuse, 'fill-opacity': 0.55 }}
            />
            <Layer
              key="tcc-offline-parks"
              id="tcc-offline-parks"
              type="fill"
              filter={['match', ['get', 'kind'], ['park', 'pitch'], true, false]}
              paint={{ 'fill-color': mapColors.parks, 'fill-opacity': 0.8 }}
            />
            <Layer
              key="tcc-offline-parking"
              id="tcc-offline-parking"
              type="fill"
              filter={['==', ['get', 'kind'], 'parking']}
              paint={{ 'fill-color': mapColors.parking, 'fill-opacity': 0.9 }}
            />
            <Layer
              key="tcc-offline-water"
              id="tcc-offline-water"
              type="fill"
              filter={['==', ['get', 'kind'], 'water']}
              paint={{ 'fill-color': mapColors.water, 'fill-opacity': 0.95 }}
            />
            <Layer
              key="tcc-offline-buildings"
              id="tcc-offline-buildings"
              type="fill"
              filter={['==', ['get', 'kind'], 'building']}
              paint={{
                'fill-color': mapColors.building,
                'fill-outline-color': mapColors.buildingOutline,
                'fill-opacity': 0.95,
              }}
            />
            <Layer
              key="tcc-offline-roads-casing"
              id="tcc-offline-roads-casing"
              type="line"
              filter={['==', ['get', 'kind'], 'road']}
              layout={{ 'line-cap': 'round', 'line-join': 'round' }}
              paint={{
                'line-color': mapColors.roadCasing,
                'line-width': [
                  'match',
                  ['get', 'highway'],
                  ['primary', 'secondary', 'trunk', 'trunk_link'],
                  5,
                  ['residential', 'tertiary'],
                  3.5,
                  2.5,
                ],
              }}
            />
            <Layer
              key="tcc-offline-roads"
              id="tcc-offline-roads"
              type="line"
              filter={['==', ['get', 'kind'], 'road']}
              layout={{ 'line-cap': 'round', 'line-join': 'round' }}
              paint={{
                'line-color': mapColors.roads,
                'line-width': [
                  'match',
                  ['get', 'highway'],
                  ['primary', 'secondary', 'trunk', 'trunk_link'],
                  3,
                  ['residential', 'tertiary'],
                  1.8,
                  1.2,
                ],
              }}
            />
            <Layer
              key="tcc-offline-paths-casing"
              id="tcc-offline-paths-casing"
              type="line"
              filter={['==', ['get', 'kind'], 'path']}
              layout={{ 'line-cap': 'round', 'line-join': 'round' }}
              paint={{
                'line-color': mapColors.pathCasing,
                'line-width': 4,
                'line-opacity': 0.95,
              }}
            />
            <Layer
              key="tcc-offline-paths"
              id="tcc-offline-paths"
              type="line"
              filter={['==', ['get', 'kind'], 'path']}
              layout={{ 'line-cap': 'round', 'line-join': 'round' }}
              paint={{
                'line-color': mapColors.paths,
                'line-width': 2,
                'line-dasharray': [2, 1.5],
                'line-opacity': 0.9,
              }}
            />
            <Layer
              key="tcc-offline-streams"
              id="tcc-offline-streams"
              type="line"
              filter={['==', ['get', 'kind'], 'stream']}
              layout={{ 'line-cap': 'round', 'line-join': 'round' }}
              paint={{ 'line-color': mapColors.streams, 'line-width': 3 }}
            />
          </GeoJSONSource>
          <RasterSource
            key="tcc-satellite"
            id="tcc-satellite"
            attribution="Source: Esri, Vantor, Earthstar Geographics, and the GIS User Community"
            maxzoom={MAX_TCC_MAP_ZOOM}
            tileSize={256}
            tiles={[tccSatelliteTileUrl]}
          >
            <Layer
              key="tcc-satellite-imagery"
              id="tcc-satellite-imagery"
              type="raster"
              layout={{ visibility: isSatelliteView ? 'visible' : 'none' }}
              paint={{
                'raster-resampling': 'linear',
                'raster-fade-duration': 150,
              }}
            />
          </RasterSource>
          <GeoJSONSource key="tcc-park-mask" id="tcc-park-mask" data={TCC_PARK_MASK}>
            <Layer
              key="tcc-park-outside-mask"
              id="tcc-park-outside-mask"
              type="fill"
              paint={{
                'fill-color': mapColors.background,
              }}
            />
          </GeoJSONSource>
          <GeoJSONSource
            key="tcc-park-boundary"
            id="tcc-park-boundary"
            data={TCC_PARK_BOUNDARY}
          >
            <Layer
              key="tcc-park-fill"
              id="tcc-park-fill"
              type="fill"
              paint={{
                'fill-color': mapColors.parkFill,
                'fill-opacity': isSatelliteView ? 0 : 0.16,
              }}
            />
            <Layer
              key="tcc-park-outline"
              id="tcc-park-outline"
              type="line"
              layout={{ 'line-join': 'round' }}
              paint={{
                'line-color': mapColors.parkOutline,
                'line-width': 3.5,
              }}
            />
          </GeoJSONSource>
          {TCC_TRAILS.map((trail) => (
            <GeoJSONSource
              key={`tcc-trail-${trail.id}`}
              id={`tcc-trail-${trail.id}`}
              data={trail}
            >
              <Layer
                key={`tcc-trail-${trail.id}-casing`}
                id={`tcc-trail-${trail.id}-casing`}
                type="line"
                layout={{ 'line-cap': 'round', 'line-join': 'round' }}
                paint={{
                  'line-color': isSatelliteView
                    ? TCC_MAP_COLORS.dark.trailCasing
                    : mapColors.trailCasing,
                  'line-width': 7,
                  'line-opacity': isSatelliteView ? 0.82 : 0.9,
                }}
              />
              <Layer
                key={`tcc-trail-${trail.id}-line`}
                id={`tcc-trail-${trail.id}-line`}
                type="line"
                layout={{ 'line-cap': 'round', 'line-join': 'round' }}
                paint={{
                  'line-color': trail.color,
                  'line-width': 4,
                  ...(trail.id === 'seasonal' ? { 'line-dasharray': [2, 1.5] } : {}),
                }}
              />
            </GeoJSONSource>
          ))}
          {TCC_PARK_PLACES.map((place) => (
            <Marker
              anchor="bottom"
              key={`tcc-place-${place.id}`}
              id={`tcc-place-${place.id}`}
              lngLat={place.coordinates}
              accessibilityLabel={translateAppText(`View ${place.label}`, language)}
              accessibilityRole="button"
              onPress={(event) => {
                event.stopPropagation?.();
                setSelectedPlace(place);
                onDismissPin();
              }}
            >
              <View pointerEvents="none" style={styles.tccPlaceMarker}>
                <View style={styles.tccPlaceTail} />
                <View style={styles.tccPlaceHead}>
                  <Text style={styles.tccPlaceIcon}>{place.icon}</Text>
                </View>
              </View>
            </Marker>
          ))}
          {visiblePins.map((pin) => (
            <Marker
              anchor="bottom"
              key={`pin-${pin.id}`}
              id={`pin-${pin.id}`}
              lngLat={[pin.longitude, pin.latitude]}
              accessibilityLabel={translateAppText(
                `Open details for ${pin.title}`,
                language,
              )}
              accessibilityRole="button"
              onPress={(event) => {
                event.stopPropagation?.();
                setSelectedPlace(null);
                onPinPress(pin);
              }}
            >
              <View pointerEvents="none" style={styles.mapPinMarker}>
                <View style={styles.mapPinTail} />
                <View style={styles.mapPinHead}>
                  <View style={styles.mapPinInner} />
                </View>
              </View>
            </Marker>
          ))}
          {draftCoordinate ? (
            <Marker
              key="draft-pin"
              anchor="bottom"
              id="draft-pin"
              lngLat={draftCoordinate}
            >
              <View style={styles.mapPinMarker}>
                <View style={[styles.mapPinTail, styles.draftMapPinTail]} />
                <View style={[styles.mapPinHead, styles.draftMapPinHead]}>
                  <View style={styles.mapPinInner} />
                </View>
              </View>
            </Marker>
          ) : null}
          {userLocation ? (
            <Marker
              key="user-location"
              anchor="center"
              id="user-location"
              lngLat={userLocation}
            >
              <View pointerEvents="none" style={styles.userLocationHalo}>
                <View style={styles.userLocationDot} />
              </View>
            </Marker>
          ) : null}
        </MapLibreMap>
        <View style={styles.satelliteMapControl}>
          <Pressable
            accessibilityLabel={
              isSatelliteView ? 'Show the regular hiking map' : 'Show satellite imagery'
            }
            accessibilityRole="button"
            accessibilityState={{ selected: isSatelliteView }}
            onPress={() => setIsSatelliteView((isSelected) => !isSelected)}
            style={[
              styles.offlineMapButton,
              isSatelliteView && styles.satelliteMapButtonSelected,
            ]}
          >
            <Text style={styles.offlineMapButtonText}>
              {isSatelliteView ? 'Satellite view · On' : 'Satellite view · Off'}
            </Text>
          </Pressable>
          <Pressable
            accessibilityLabel={
              isRequestingLocationPermission
                ? 'Requesting location permission…'
                : isTrackingUserLocation
                  ? userLocation
                    ? 'Stop sharing location'
                    : 'Getting location…'
                  : 'Show my location'
            }
            accessibilityRole="button"
            accessibilityState={{
              busy: isRequestingLocationPermission,
              selected: isTrackingUserLocation,
            }}
            disabled={isRequestingLocationPermission}
            onPress={handleToggleUserLocation}
            style={[
              styles.offlineMapButton,
              isTrackingUserLocation && styles.satelliteMapButtonSelected,
            ]}
          >
            <Text style={styles.offlineMapButtonText}>
              {isRequestingLocationPermission
                ? 'Requesting location permission…'
                : isTrackingUserLocation
                  ? userLocation
                    ? 'Stop sharing location'
                    : 'Getting location…'
                  : 'Show my location'}
            </Text>
          </Pressable>
          {locationError ? (
            <Text accessibilityRole="alert" style={styles.locationError}>
              {locationError}
            </Text>
          ) : null}
        </View>
        <View pointerEvents="none" style={styles.offlineMapAttribution}>
          <Text style={styles.offlineMapAttributionText}>
            © OpenStreetMap contributors
          </Text>
        </View>
        <View style={styles.mapZoomControls}>
          <Pressable
            accessibilityLabel="Zoom in"
            accessibilityRole="button"
            disabled={mapZoom >= MAX_TCC_MAP_ZOOM}
            onPress={() => handleZoom(1)}
            style={[
              styles.mapZoomButton,
              mapZoom >= MAX_TCC_MAP_ZOOM && styles.mapZoomButtonDisabled,
            ]}
          >
            <Text style={styles.mapZoomButtonText}>+</Text>
          </Pressable>
          <Pressable
            accessibilityLabel="Zoom out"
            accessibilityRole="button"
            disabled={mapZoom <= MIN_TCC_MAP_ZOOM}
            onPress={() => handleZoom(-1)}
            style={[
              styles.mapZoomButton,
              mapZoom <= MIN_TCC_MAP_ZOOM && styles.mapZoomButtonDisabled,
            ]}
          >
            <Text style={styles.mapZoomButtonText}>−</Text>
          </Pressable>
        </View>
        <View
          pointerEvents="none"
          style={[
            styles.mapBoundaryLegend,
            darkMode && styles.mapBoundaryLegendDark,
          ]}
        >
          <Text style={styles.mapLegendTitle}>Teaneck Creek Park</Text>
          <View style={styles.mapLegendRow}>
            <View style={styles.parkBoundarySwatch} />
            <Text style={styles.mapBoundaryLegendText}>Approx. park boundary</Text>
          </View>
          {TCC_TRAILS.map((trail) => (
            <View key={`legend-${trail.id}`} style={styles.mapLegendRow}>
              <View style={[styles.trailLegendSwatch, { backgroundColor: trail.color }]} />
              <Text style={styles.mapBoundaryLegendText}>{trail.name}</Text>
            </View>
          ))}
          <Text style={styles.mapPlacesHint}>Tap markers for site names</Text>
        </View>
        {selectedPlace ? (
          <View style={styles.mapPinPopup}>
            <View style={styles.mapPinPopupContent}>
              <Text style={styles.mapPinVisibilityLabel}>Approximate site location</Text>
              <Text style={styles.mapPinPopupTitle}>{selectedPlace.label}</Text>
            </View>
            <Pressable
              accessibilityLabel="Close site details"
              accessibilityRole="button"
              onPress={() => setSelectedPlace(null)}
              style={styles.mapPinPopupClose}
            >
              <Text style={styles.mapPinPopupCloseText}>X</Text>
            </Pressable>
          </View>
        ) : null}
        {selectedPin ? (
          <View style={styles.mapPinPopup}>
            {popupPhotoBase64 ? (
              <Image
                source={{
                  uri: `data:${popupPhotoMime || 'image/jpeg'};base64,${popupPhotoBase64}`,
                }}
                style={styles.mapPinPopupPhoto}
              />
            ) : null}
            <View style={styles.mapPinPopupContent}>
              <Text style={styles.mapPinVisibilityLabel}>
                {selectedPin.visibility === 'public'
                  ? 'Public · visible to everyone'
                  : 'Private · only on this device'}
              </Text>
              {selectedPinAddedDate ? (
                <Text style={styles.mapPinAddedDate}>
                  Added {selectedPinAddedDate}
                </Text>
              ) : null}
              {editingPinId === selectedPin.id ? (
                <>
                  <TextInput
                    accessibilityLabel="Edit pin title"
                    editable={updatingPinId !== selectedPin.id}
                    maxLength={120}
                    onChangeText={onEditPinTitleChange}
                    placeholder="Pin title"
                    style={styles.mapPinPopupInput}
                    value={editPinTitle}
                  />
                  <TextInput
                    accessibilityLabel="Edit pin description"
                    editable={updatingPinId !== selectedPin.id}
                    maxLength={2000}
                    multiline
                    onChangeText={onEditPinDescriptionChange}
                    placeholder="Pin description"
                    style={[styles.mapPinPopupInput, styles.mapPinPopupEditDescription]}
                    value={editPinDescription}
                  />
                  <View style={styles.mapPinPopupPhotoActions}>
                    <Pressable
                      accessibilityRole="button"
                      disabled={updatingPinId === selectedPin.id}
                      onPress={onChooseEditPhoto}
                      style={styles.mapPinPopupPhotoAction}
                    >
                      <Text style={styles.mapPinPopupPhotoActionText}>
                        {editPinPhoto ? 'Change photo' : 'Add photo'}
                      </Text>
                    </Pressable>
                    {editPinPhoto ? (
                      <Pressable
                        accessibilityRole="button"
                        disabled={updatingPinId === selectedPin.id}
                        onPress={onRemoveEditPhoto}
                        style={styles.mapPinPopupPhotoRemove}
                      >
                        <Text style={styles.mapPinPopupPhotoRemoveText}>Remove</Text>
                      </Pressable>
                    ) : null}
                  </View>
                  <View style={styles.mapPinPopupEditActions}>
                    <Pressable
                      accessibilityRole="button"
                      disabled={updatingPinId === selectedPin.id}
                      onPress={() => onSavePinEdit(selectedPin)}
                      style={[styles.mapPinPopupAction, styles.mapPinPopupEditSave]}
                    >
                      <Text style={styles.mapPinPopupActionText}>
                        {updatingPinId === selectedPin.id ? 'Saving…' : 'Save'}
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      disabled={updatingPinId === selectedPin.id}
                      onPress={onCancelEditPin}
                      style={styles.mapPinPopupEditCancel}
                    >
                      <Text style={styles.mapPinPopupEditCancelText}>Cancel</Text>
                    </Pressable>
                  </View>
                </>
              ) : (
                <>
                  <Text numberOfLines={1} style={styles.mapPinPopupTitle}>
                    {selectedPin.title}
                  </Text>
                  <Text numberOfLines={3} style={styles.mapPinPopupDescription}>
                    {selectedPin.description}
                  </Text>
                  {selectedPin.visibility === 'private' || selectedPin.isOwner ? (
                    <>
                      <Pressable
                        accessibilityRole="button"
                        disabled={updatingPinId === selectedPin.id}
                        onPress={() => onEditPin(selectedPin)}
                        style={styles.mapPinPopupAction}
                      >
                        <Text style={styles.mapPinPopupActionText}>Edit pin</Text>
                      </Pressable>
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
                </>
              )}
              {mapPinError ? (
                <Text accessibilityRole="alert" style={styles.mapPinPopupError}>
                  {mapPinError}
                </Text>
              ) : null}
            </View>
            <Pressable
              accessibilityLabel="Close pin details"
              accessibilityRole="button"
              disabled={updatingPinId === selectedPin.id}
              onPress={onDismissPin}
              style={styles.mapPinPopupClose}
            >
              <Text style={styles.mapPinPopupCloseText}>X</Text>
            </Pressable>
          </View>
        ) : null}
      </View>
      <View style={styles.pinDateFilter}>
        <Text style={styles.pinDateFilterLabel}>Filter pins by date added</Text>
        <View style={styles.pinDateFilterOptions}>
          {PIN_DATE_FILTERS.map((filter) => {
            const isSelected = pinDateFilter === filter.id;
            return (
              <Pressable
                key={filter.id}
                accessibilityLabel={`Date filter: ${filter.label}`}
                accessibilityRole="radio"
                accessibilityState={{ checked: isSelected }}
                onPress={() => {
                  setPinDateFilter(filter.id);
                  setSelectedPlace(null);
                  onDismissPin();
                }}
                style={[
                  styles.pinDateFilterOption,
                  isSelected && styles.pinDateFilterOptionSelected,
                ]}
              >
                <Text
                  style={[
                    styles.pinDateFilterOptionText,
                    isSelected && styles.pinDateFilterOptionTextSelected,
                  ]}
                >
                  {filter.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={styles.pinDateFilterLabel}>Filter by image</Text>
        <View style={styles.pinDateFilterOptions}>
          {PIN_IMAGE_FILTERS.map((filter) => {
            const isSelected = pinImageFilter === filter.id;
            return (
              <Pressable
                key={filter.id}
                accessibilityLabel={`Image filter: ${filter.label}`}
                accessibilityRole="radio"
                accessibilityState={{ checked: isSelected }}
                onPress={() => {
                  setPinImageFilter(filter.id);
                  setSelectedPlace(null);
                  onDismissPin();
                }}
                style={[
                  styles.pinDateFilterOption,
                  isSelected && styles.pinDateFilterOptionSelected,
                ]}
              >
                <Text
                  style={[
                    styles.pinDateFilterOptionText,
                    isSelected && styles.pinDateFilterOptionTextSelected,
                  ]}
                >
                  {filter.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={styles.pinDateFilterCount}>
          Showing {visiblePins.length} of {pinsWithinPark.length}{' '}
          {pinsWithinPark.length === 1 ? 'pin' : 'pins'}
        </Text>
      </View>
      {children}
      <Text style={styles.mapCaption}>
        Approx. Red Trail trace: {approximateRedTrailLengthKm} km. Trail paths,
        boundary, and site markers are approximate traces from published maps.
      </Text>
    </>
  );
}

function TabIcon({ page, active }) {
  const color = active ? '#286343' : '#53665A';

  if (page === 'Settings') {
    return (
      <View
        accessibilityElementsHidden
        style={[styles.tabIconBadge, { borderColor: color }]}
      >
        <Text style={[styles.tabIconBadgeText, { color }]}>⚙</Text>
      </View>
    );
  }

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

  if (page === 'Users') {
    return (
      <View
        accessibilityElementsHidden
        style={[styles.tabIconBadge, { borderColor: color }]}
      >
        <Text style={[styles.tabIconBadgeText, { color }]}>U</Text>
      </View>
    );
  }

  if (page === 'Data') {
    return (
      <View
        accessibilityElementsHidden
        style={[styles.tabIconBadge, { borderColor: color }]}
      >
        <Text style={[styles.tabIconBadgeText, { color }]}>D</Text>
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

function PlantHeightScatterPlot() {
  const dayTicks = SAMPLE_PLANT_HEIGHTS.map(({ day }) => day);

  return (
    <View style={styles.scatterChartCard}>
      <Text style={styles.cardTitle}>Sample plant growth</Text>
      <Text style={styles.scatterChartCaption}>
        Illustrative plant-height measurements collected over seven days.
      </Text>
      <View style={styles.scatterChart}>
        <View style={styles.scatterYAxisLabelContainer}>
          <Text style={styles.scatterYAxisLabel}>Plant height (meters)</Text>
        </View>
        <View style={styles.scatterYTicks}>
          {PLANT_HEIGHT_TICKS.map((tick) => (
            <View key={tick} style={styles.scatterTickRow}>
              <Text style={styles.scatterTickText}>{tick.toFixed(1)}</Text>
            </View>
          ))}
        </View>
        <View style={styles.scatterPlotColumn}>
          <View style={styles.scatterPlotArea}>
            {PLANT_HEIGHT_TICKS.map((tick, index) => (
              <View
                key={`horizontal-${tick}`}
                style={[
                  styles.scatterHorizontalGrid,
                  { top: `${(index / (PLANT_HEIGHT_TICKS.length - 1)) * 100}%` },
                ]}
              />
            ))}
            {dayTicks.map((day, index) => (
              <View
                key={`vertical-${day}`}
                style={[
                  styles.scatterVerticalGrid,
                  { left: `${(index / (dayTicks.length - 1)) * 100}%` },
                ]}
              />
            ))}
            {SAMPLE_PLANT_HEIGHTS.map(({ day, height }) => {
              const xPosition = ((day - 1) / (dayTicks.length - 1)) * 100;
              const yPosition = ((height - 0.1) / (0.7 - 0.1)) * 100;
              return (
                <View
                  accessible
                  accessibilityLabel={`Day ${day}, plant height ${height.toFixed(2)} meters`}
                  accessibilityRole="image"
                  key={day}
                  style={[
                    styles.scatterPoint,
                    { left: `${xPosition}%`, bottom: `${yPosition}%` },
                  ]}
                />
              );
            })}
          </View>
          <View style={styles.scatterXTicks}>
            {dayTicks.map((day) => (
              <View key={day} style={styles.scatterTickRow}>
                <Text style={styles.scatterTickText}>{day}</Text>
              </View>
            ))}
          </View>
          <Text style={styles.scatterXAxisLabel}>Days</Text>
        </View>
      </View>
      <View style={styles.scatterLegend}>
        <View style={styles.scatterLegendDot} />
        <Text style={styles.scatterLegendText}>Sample measurement</Text>
      </View>
      <Text style={styles.scatterScaleNote}>Y-axis range: 0.1–0.7 meters</Text>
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
  isSendingPasswordReset,
  errorMessage,
  passwordResetMessage,
  settingsError,
  isAuthConfigured,
  onEmailChange,
  onPasswordChange,
  onSubmit,
  onPasswordReset,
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
            {settingsError ? (
              <Text accessibilityRole="alert" style={styles.error}>
                {settingsError}
              </Text>
            ) : null}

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
                  disabled={isSubmitting || isSendingPasswordReset}
                  onPress={onSubmit}
                  style={[
                    styles.primaryButton,
                    (isSubmitting || isSendingPasswordReset) && styles.disabledButton,
                  ]}
                >
                  {isSubmitting ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.primaryButtonText}>
                      {isCreatingAccount ? 'Create account' : 'Sign in'}
                    </Text>
                  )}
                </Pressable>
                {!isCreatingAccount ? (
                  <>
                    <Pressable
                      accessibilityRole="button"
                      disabled={isSubmitting || isSendingPasswordReset}
                      onPress={onPasswordReset}
                      style={styles.forgotPasswordButton}
                    >
                      {isSendingPasswordReset ? (
                        <ActivityIndicator color="#286343" size="small" />
                      ) : (
                        <Text style={styles.modeButtonText}>Forgot password?</Text>
                      )}
                    </Pressable>
                    {passwordResetMessage ? (
                      <Text accessibilityRole="alert" style={styles.resetStatus}>
                        {passwordResetMessage}
                      </Text>
                    ) : null}
                  </>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  disabled={isSubmitting || isSendingPasswordReset}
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
      visibility, remote_id AS remoteId, owner_token AS ownerToken,
      created_at AS createdAt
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

async function updateSQLiteMapPin(id, title, description, photoMime, photoBase64) {
  await initializeSQLiteShowcaseDatabase();
  const result = await showcaseDatabase.runAsync(
    `UPDATE map_pins
     SET title = ?, description = ?, photo_mime = ?, photo_base64 = ?
     WHERE id = ?`,
    title,
    description,
    photoMime,
    photoBase64,
    id,
  );
  if (result.changes === 0) {
    throw new Error('This map pin no longer exists on this device.');
  }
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
  const [appTheme, setAppTheme] = useState('light');
  const [language, setLanguage] = useState('en');
  const [isAppSettingsReady, setIsAppSettingsReady] = useState(false);
  const [appSettingsError, setAppSettingsError] = useState('');
  const [user, setUser] = useState(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [isGuest, setIsGuest] = useState(false);
  const [isAdminUser, setIsAdminUser] = useState(false);
  const [adminAccessError, setAdminAccessError] = useState('');
  const [adminUsers, setAdminUsers] = useState([]);
  const [adminUserFilter, setAdminUserFilter] = useState('all');
  const [isLoadingAdminUsers, setIsLoadingAdminUsers] = useState(false);
  const [hasLoadedAdminUsers, setHasLoadedAdminUsers] = useState(false);
  const [adminUsersError, setAdminUsersError] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isCreatingAccount, setIsCreatingAccount] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSendingPasswordReset, setIsSendingPasswordReset] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [passwordResetMessage, setPasswordResetMessage] = useState('');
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
  const [editingMapPinId, setEditingMapPinId] = useState(null);
  const [editPinTitle, setEditPinTitle] = useState('');
  const [editPinDescription, setEditPinDescription] = useState('');
  const [editPinPhoto, setEditPinPhoto] = useState(null);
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
  const [aiDraftMessage, setAiDraftMessage] = useState('');
  const [aiMessages, setAiMessages] = useState([
    {
      id: 'sample-welcome',
      sender: 'ai',
      text: 'Hi! I can help you explore trails, wildlife, and conservancy events. What would you like to know?',
    },
  ]);

  useEffect(() => {
    let isCurrent = true;

    async function loadAppSettings() {
      try {
        const storedSettings = await AsyncStorage.getItem(APP_SETTINGS_STORAGE_KEY);
        if (!isCurrent || !storedSettings) return;

        const parsedSettings = JSON.parse(storedSettings);
        if (parsedSettings.theme === 'light' || parsedSettings.theme === 'dark') {
          setAppTheme(parsedSettings.theme);
        }
        if (APP_SUPPORTED_LANGUAGES.includes(parsedSettings.language)) {
          setLanguage(parsedSettings.language);
        }
      } catch (error) {
        if (isCurrent) {
          setAppSettingsError(`Unable to load preferences: ${error.message}`);
        }
      } finally {
        if (isCurrent) setIsAppSettingsReady(true);
      }
    }

    loadAppSettings();
    return () => {
      isCurrent = false;
    };
  }, []);

  useEffect(() => {
    if (!isAppSettingsReady) return undefined;
    let isCurrent = true;

    AsyncStorage.setItem(
      APP_SETTINGS_STORAGE_KEY,
      JSON.stringify({ theme: appTheme, language }),
    )
      .then(() => {
        if (isCurrent) setAppSettingsError('');
      })
      .catch((error) => {
        if (isCurrent) {
          setAppSettingsError(`Unable to save preferences: ${error.message}`);
        }
      });

    return () => {
      isCurrent = false;
    };
  }, [appTheme, language, isAppSettingsReady]);

  const appSettingsContext = {
    darkMode: appTheme === 'dark',
    language,
  };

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
    let isCurrent = true;
    setIsAdminUser(false);
    setAdminUsers([]);
    setIsLoadingAdminUsers(false);
    setHasLoadedAdminUsers(false);
    setAdminUsersError('');
    setActivePage((current) => (current === 'Users' ? 'Home' : current));
    if (!user) {
      setAdminAccessError('');
      return () => {
        isCurrent = false;
      };
    }

    setAdminAccessError('');
    requestApi('/api/admin/access', {}, user)
      .then(({ isAdmin }) => {
        if (!isCurrent) return;
        if (typeof isAdmin !== 'boolean') {
          throw new Error('The server returned an invalid admin access response.');
        }
        setIsAdminUser(isAdmin);
      })
      .catch((error) => {
        if (!isCurrent) return;
        setIsAdminUser(false);
        setAdminAccessError(error.message);
      });

    return () => {
      isCurrent = false;
    };
  }, [user]);

  useEffect(() => {
    if (activePage !== 'Users' || !user || !isAdminUser) {
      return undefined;
    }

    let isCurrent = true;
    setAdminUsers([]);
    setIsLoadingAdminUsers(true);
    setHasLoadedAdminUsers(false);
    setAdminUsersError('');
    requestApi('/api/admin/users', {}, user)
      .then(({ users }) => {
        if (!Array.isArray(users)) {
          throw new Error('The server returned an invalid user list.');
        }
        if (isCurrent) {
          setAdminUsers(users);
          setHasLoadedAdminUsers(true);
        }
      })
      .catch((error) => {
        if (isCurrent) setAdminUsersError(error.message);
      })
      .finally(() => {
        if (isCurrent) setIsLoadingAdminUsers(false);
      });

    return () => {
      isCurrent = false;
    };
  }, [activePage, user, isAdminUser]);

  useEffect(() => {
    if (!isAdminUser && activePage === 'Users') {
      setActivePage('Home');
    }
  }, [activePage, isAdminUser]);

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
    setPasswordResetMessage('');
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

  async function handlePasswordReset() {
    setErrorMessage('');
    setPasswordResetMessage('');
    const trimmedEmail = email.trim();

    if (!trimmedEmail) {
      setErrorMessage('Enter your email address first.');
      return;
    }

    if (!firebaseAuth) {
      setErrorMessage('Firebase authentication is disabled for this build.');
      return;
    }

    setIsSendingPasswordReset(true);
    try {
      await sendPasswordResetEmail(firebaseAuth, trimmedEmail);
    } catch (error) {
      if (error?.code !== 'auth/user-not-found') {
        setErrorMessage(
          error?.code
            ? getAuthErrorMessage(error.code)
            : error.message,
        );
        return;
      }
    } finally {
      setIsSendingPasswordReset(false);
    }

    setPasswordResetMessage(
      'If an account exists for that email, a password reset email has been sent.',
    );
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
      translateAppText('Remove local trail?', language),
      translateAppText(
        `Remove "${trail.name}" from this device? This cannot be undone.`,
        language,
      ),
      [
        { text: translateAppText('Cancel', language), style: 'cancel' },
        {
          text: translateAppText('Remove', language),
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
    if (!isWithinTccPark(coordinate[0], coordinate[1])) {
      setDraftPinCoordinate(null);
      setSelectedMapPin(null);
      setEditingMapPinId(null);
      setEditPinPhoto(null);
      setMapPinError(
        'Choose a location inside the approximate Teaneck Creek Park boundary.',
      );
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
    setEditingMapPinId(null);
    setEditPinPhoto(null);
    setMapPinError('');
  }

  function handleMapPinPress(pin) {
    setDraftPinCoordinate(null);
    setSelectedMapPin(pin);
    setEditingMapPinId(null);
    setEditPinPhoto(null);
    setMapPinError('');
  }

  function handleEditMapPin(pin) {
    setEditingMapPinId(pin.id);
    setEditPinTitle(pin.title);
    setEditPinDescription(pin.description);
    setEditPinPhoto(
      pin.photoBase64
        ? { base64: pin.photoBase64, mimeType: pin.photoMime || 'image/jpeg' }
        : null,
    );
    setMapPinError('');
  }

  function handleCancelEditMapPin() {
    setEditingMapPinId(null);
    setEditPinPhoto(null);
    setMapPinError('');
  }

  function handleChooseMapPinLocation() {
    setMapPinError('');
    mapPageScrollRef.current?.scrollTo({ y: 0, animated: true });
  }

  async function chooseMapPinPhoto(onPhotoChange) {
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

    const mimeType = asset.mimeType ?? 'image/jpeg';
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(mimeType)) {
      setMapPinError('Photo must be a JPEG, PNG, or WebP image.');
      return;
    }

    onPhotoChange({
      base64: asset.base64,
      mimeType,
    });
  }

  async function handleChooseMapPinPhoto() {
    await chooseMapPinPhoto(setPinPhoto);
  }

  async function handleChooseEditMapPinPhoto() {
    await chooseMapPinPhoto(setEditPinPhoto);
  }

  async function handleSaveMapPin() {
    if (!draftPinCoordinate) {
      setMapPinError('Choose a location on the map before saving.');
      return;
    }
    if (!isWithinTccPark(draftPinCoordinate[0], draftPinCoordinate[1])) {
      setMapPinError(
        'Choose a location inside the approximate Teaneck Creek Park boundary.',
      );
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

  async function handleSaveMapPinEdit(pin) {
    const title = editPinTitle.trim();
    const description = editPinDescription.trim();
    const photoMime = editPinPhoto?.mimeType ?? null;
    const photoBase64 = editPinPhoto?.base64 ?? null;
    if (!title || title.length > 120) {
      setMapPinError('Pin title must be between 1 and 120 characters.');
      return;
    }
    if (!description || description.length > 2000) {
      setMapPinError('Pin description must be between 1 and 2000 characters.');
      return;
    }
    if (
      pin.visibility === 'public' &&
      (!pin.isOwner || !pin.remoteId || !pin.ownerToken)
    ) {
      setMapPinError('Only the device that published this pin can edit it.');
      return;
    }

    setUpdatingMapPinId(pin.id);
    setMapPinError('');
    try {
      let updatedPin = {
        ...pin,
        title,
        description,
        photoMime: photoMime ?? '',
        photoBase64: photoBase64 ?? '',
      };
      if (pin.visibility === 'public') {
        const { mapPin } = await requestApi(`/api/map-pins/${pin.remoteId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            ownerToken: pin.ownerToken,
            title,
            description,
            photoMime,
            photoBase64,
          }),
        });
        updatedPin = {
          ...mapPin,
          id: pin.id,
          visibility: 'public',
          remoteId: pin.remoteId,
          ownerToken: pin.ownerToken,
          isOwner: true,
        };
      }

      try {
        await updateSQLiteMapPin(
          pin.id,
          title,
          description,
          photoMime ?? '',
          photoBase64 ?? '',
        );
      } catch (error) {
        if (pin.visibility !== 'public') {
          throw error;
        }
        setMapPinError(
          `Pin updated publicly, but its on-device copy could not be updated: ${error.message}`,
        );
      }

      setMapPins((current) =>
        current.map((currentPin) =>
          currentPin.id === pin.id ? updatedPin : currentPin,
        ),
      );
      setSelectedMapPin(updatedPin);
      setEditingMapPinId(null);
      setEditPinPhoto(null);
    } catch (error) {
      setMapPinError(error.message);
    } finally {
      setUpdatingMapPinId(null);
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
      setEditingMapPinId(null);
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
      translateAppText('Remove map pin?', language),
      translateAppText(
        pin.visibility === 'public'
          ? `Remove "${pin.title}" for everyone?`
          : `Remove "${pin.title}" from this device?`,
        language,
      ),
      [
        { text: translateAppText('Cancel', language), style: 'cancel' },
        {
          text: translateAppText('Remove', language),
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

  function handleSendAiMessage() {
    const message = aiDraftMessage.trim();
    if (!message) return;

    setAiMessages((current) => [
      ...current,
      { id: `local-${current.length}`, sender: 'user', text: message },
    ]);
    setAiDraftMessage('');
  }

  const isDisplayAdmin = Boolean(
    user?.email &&
      DISPLAY_ADMIN_EMAILS.has(user.email.trim().toLowerCase()),
  );
  const pages = [
    'Home',
    'Map',
    ...(isDisplayAdmin ? ['Data'] : []),
    'AI',
    'Feedback',
    ...(isAdminUser ? ['Users'] : []),
    'Settings',
  ];
  const filteredAdminUsers = adminUsers.filter(
    (adminUser) => adminUserFilter === 'all' || adminUser.role === adminUserFilter,
  );
  const adminUserCounts = {
    all: adminUsers.length,
    admin: adminUsers.filter((adminUser) => adminUser.role === 'admin').length,
    visitor: adminUsers.filter((adminUser) => adminUser.role === 'visitor').length,
  };

  useEffect(() => {
    if (!isDisplayAdmin && activePage === 'Data') {
      setActivePage('Home');
    }
  }, [activePage, isDisplayAdmin]);

  if (!isAuthReady || !isAppSettingsReady) {
    return (
      <AppSettingsContext.Provider value={appSettingsContext}>
        <AppStatusBar />
        <SafeAreaView style={styles.safeArea}>
          <View style={styles.authLoading}>
            <ActivityIndicator color="#286343" size="large" />
            <Text style={styles.authLoadingText}>Checking your account…</Text>
          </View>
        </SafeAreaView>
      </AppSettingsContext.Provider>
    );
  }

  if (!user && !isGuest) {
    return (
      <AppSettingsContext.Provider value={appSettingsContext}>
        <AppStatusBar />
        <LoginScreen
          email={email}
          errorMessage={errorMessage}
          isAuthConfigured={Boolean(firebaseAuth)}
          isCreatingAccount={isCreatingAccount}
          isSendingPasswordReset={isSendingPasswordReset}
          isSubmitting={isSubmitting}
          passwordResetMessage={passwordResetMessage}
          settingsError={appSettingsError}
          onPasswordReset={handlePasswordReset}
          onContinueAsGuest={() => {
            setErrorMessage('');
            setPasswordResetMessage('');
            setIsGuest(true);
          }}
          onEmailChange={(value) => {
            setEmail(value);
            setPasswordResetMessage('');
          }}
          onPasswordChange={setPassword}
          onSubmit={handleSubmit}
          onToggleMode={() => {
            setErrorMessage('');
            setPasswordResetMessage('');
            setIsCreatingAccount((current) => !current);
          }}
          password={password}
        />
      </AppSettingsContext.Provider>
    );
  }

  return (
    <AppSettingsContext.Provider value={appSettingsContext}>
    <AppStatusBar />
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
                <View style={styles.adminCheckerCard}>
                  <Text style={styles.cardTitle}>Admin checker</Text>
                  <Text style={styles.adminCheckerRole}>
                    Account type: {isGuest ? 'Guest' : isDisplayAdmin ? 'Admin' : 'Visitor'}
                  </Text>
                  <Text style={styles.adminCheckerNote}>
                    Display-only check based on the account email. It does not grant
                    or enforce access to admin features.
                  </Text>
                </View>
                {adminAccessError ? (
                  <Text accessibilityRole="alert" style={styles.adminCheckerWarning}>
                    Server-side admin access is not verified: {adminAccessError}
                  </Text>
                ) : null}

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

            {activePage === 'Settings' ? (
              <>
                <Text style={styles.brand}>TEANECK CREEK CONSERVANCY</Text>
                <Text style={styles.title}>Settings</Text>
                <View style={styles.featureCard}>
                  <Text style={styles.cardTitle}>Appearance</Text>
                  <Text style={styles.settingsDescription}>
                    Choose how the app looks on this device.
                  </Text>
                  <View style={styles.settingsToggleRow}>
                    <Text style={styles.settingsOptionText}>
                      {appTheme === 'dark' ? 'Dark mode' : 'Light mode'}
                    </Text>
                    <Switch
                      accessibilityLabel={translateAppText('Dark mode', language)}
                      accessibilityRole="switch"
                      accessibilityState={{ checked: appTheme === 'dark' }}
                      onValueChange={(enabled) => {
                        setAppTheme(enabled ? 'dark' : 'light');
                      }}
                      thumbColor="#FFFFFF"
                      trackColor={{ false: '#B9C8BC', true: '#286343' }}
                      value={appTheme === 'dark'}
                    />
                  </View>
                </View>

                <View style={styles.featureCard}>
                  <Text style={styles.cardTitle}>Language</Text>
                  <Text style={styles.settingsDescription}>
                    Choose the language used throughout the app.
                  </Text>
                  <View style={styles.settingsOptionRow}>
                    {[
                      { value: 'en', label: 'English' },
                      { value: 'es', label: 'Spanish' },
                      { value: 'zh', label: '中文' },
                      { value: 'ko', label: '한국어' },
                    ].map((option) => (
                      <Pressable
                        accessibilityRole="radio"
                        accessibilityState={{ checked: language === option.value }}
                        key={option.value}
                        onPress={() => {
                          setLanguage(option.value);
                        }}
                        style={[
                          styles.settingsOption,
                          language === option.value && styles.settingsOptionSelected,
                        ]}
                      >
                        <Text
                          style={[
                            styles.settingsOptionText,
                            language === option.value && styles.settingsOptionTextSelected,
                          ]}
                        >
                          {option.label}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
                {appSettingsError ? (
                  <Text accessibilityRole="alert" style={styles.error}>
                    {appSettingsError}
                  </Text>
                ) : null}
              </>
            ) : null}

            {activePage === 'Map' ? (
              <>
                <Text style={styles.brand}>TEANECK CREEK CONSERVANCY</Text>
                <Text style={styles.title}>Map</Text>
                <TrailMap
                  draftCoordinate={draftPinCoordinate}
                  editPinDescription={editPinDescription}
                  editPinPhoto={editPinPhoto}
                  editPinTitle={editPinTitle}
                  editingPinId={editingMapPinId}
                  mapPinError={selectedMapPin ? mapPinError : ''}
                  onCancelEditPin={handleCancelEditMapPin}
                  onChooseEditPhoto={handleChooseEditMapPinPhoto}
                  onDismissPin={() => {
                    setSelectedMapPin(null);
                    setEditingMapPinId(null);
                    setEditPinPhoto(null);
                    setMapPinError('');
                  }}
                  onEditPin={handleEditMapPin}
                  onEditPinDescriptionChange={setEditPinDescription}
                  onEditPinTitleChange={setEditPinTitle}
                  onMapPress={handleMapPress}
                  onPinPress={handleMapPinPress}
                  onRemoveEditPhoto={() => {
                    setEditPinPhoto(null);
                    setMapPinError('');
                  }}
                  onRemovePin={confirmRemoveMapPin}
                  onSavePinEdit={handleSaveMapPinEdit}
                  onTogglePinVisibility={handleToggleMapPinVisibility}
                  pins={mapPins}
                  selectedPin={selectedMapPin}
                  updatingPinId={updatingMapPinId}
                >
                  <MapPinBuilder
                    draftCoordinate={draftPinCoordinate}
                    isSavingMapPin={isSavingMapPin}
                    mapPinError={selectedMapPin ? '' : mapPinError}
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

            {activePage === 'Data' && isDisplayAdmin ? (
              <>
                <Text style={styles.brand}>TEANECK CREEK CONSERVANCY</Text>
                <Text style={styles.title}>Data</Text>
                <PlantHeightScatterPlot />
              </>
            ) : null}

            {activePage === 'AI' ? (
              <>
                <Text style={styles.brand}>TEANECK CREEK CONSERVANCY</Text>
                <Text style={styles.title}>AI Guide</Text>
                <View style={styles.aiChatCard}>
                  <Text style={styles.aiChatNotice}>
                    Demo chat only. Messages stay on this screen; no AI response is generated.
                  </Text>
                  <View style={styles.aiMessageList}>
                    {aiMessages.map((message) => {
                      const isAssistantMessage = message.sender === 'ai';
                      return (
                        <View
                          key={message.id}
                          style={[
                            styles.aiMessageBubble,
                            isAssistantMessage
                              ? styles.aiAssistantBubble
                              : styles.aiUserBubble,
                          ]}
                        >
                          <Text
                            style={[
                              styles.aiMessageSender,
                              isAssistantMessage
                                ? styles.aiAssistantMessageText
                                : styles.aiUserMessageText,
                            ]}
                          >
                            {isAssistantMessage ? 'AI Guide · sample' : 'You'}
                          </Text>
                          <Text
                            style={[
                              styles.aiMessageText,
                              isAssistantMessage
                                ? styles.aiAssistantMessageText
                                : styles.aiUserMessageText,
                            ]}
                          >
                            {message.text}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                  <View style={styles.aiComposer}>
                    <TextInput
                      accessibilityLabel="Write a message"
                      maxLength={500}
                      onChangeText={setAiDraftMessage}
                      onSubmitEditing={handleSendAiMessage}
                      placeholder="Write a message..."
                      placeholderTextColor="#7B8A7F"
                      returnKeyType="send"
                      style={styles.aiComposerInput}
                      value={aiDraftMessage}
                    />
                    <Pressable
                      accessibilityLabel="Send message"
                      accessibilityRole="button"
                      disabled={!aiDraftMessage.trim()}
                      onPress={handleSendAiMessage}
                      style={[
                        styles.aiSendButton,
                        !aiDraftMessage.trim() && styles.disabledButton,
                      ]}
                    >
                      <Text style={styles.aiSendButtonText}>Send</Text>
                    </Pressable>
                  </View>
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

            {activePage === 'Users' && isAdminUser ? (
              <>
                <Text style={styles.brand}>TEANECK CREEK CONSERVANCY</Text>
                <Text style={styles.title}>User directory</Text>
                <Text style={styles.trailDescription}>
                  Firebase accounts are classified as admins or visitors. Guest sessions are not listed.
                </Text>
                <View style={styles.adminUserFilterRow}>
                  {['all', 'admin', 'visitor'].map((filter) => {
                    const label =
                      filter === 'all' ? 'All' : filter === 'admin' ? 'Admins' : 'Visitors';
                    return (
                      <Pressable
                        accessibilityRole="radio"
                        accessibilityState={{ checked: adminUserFilter === filter }}
                        key={filter}
                        onPress={() => setAdminUserFilter(filter)}
                        style={[
                          styles.adminUserFilterButton,
                          adminUserFilter === filter && styles.adminUserFilterButtonSelected,
                        ]}
                      >
                        <Text
                          style={[
                            styles.adminUserFilterText,
                            adminUserFilter === filter && styles.adminUserFilterTextSelected,
                          ]}
                        >
                          {label} ({adminUserCounts[filter]})
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                {isLoadingAdminUsers ? (
                  <ActivityIndicator color="#286343" size="large" />
                ) : null}
                {adminUsersError ? (
                  <Text accessibilityRole="alert" style={styles.error}>
                    Unable to load users: {adminUsersError}
                  </Text>
                ) : null}
                {hasLoadedAdminUsers &&
                !adminUsersError &&
                filteredAdminUsers.length === 0 ? (
                  <Text style={styles.emptyState}>No accounts match this filter.</Text>
                ) : null}
                {filteredAdminUsers.map((adminUser) => (
                  <View key={adminUser.uid} style={styles.adminUserCard}>
                    <View style={styles.adminUserHeader}>
                      <View style={styles.flex}>
                        <Text style={styles.cardTitle}>
                          {adminUser.displayName || adminUser.email || 'Firebase user'}
                        </Text>
                        {adminUser.displayName && adminUser.email ? (
                          <Text style={styles.trailDescription}>{adminUser.email}</Text>
                        ) : null}
                      </View>
                      <Text
                        style={[
                          styles.adminUserRole,
                          adminUser.role === 'admin' && styles.adminUserRoleAdmin,
                        ]}
                      >
                        {adminUser.role === 'admin' ? 'Admin' : 'Visitor'}
                      </Text>
                    </View>
                    <Text selectable style={styles.adminUserUid}>
                      UID: {adminUser.uid}
                    </Text>
                    {adminUser.disabled ? (
                      <Text style={styles.adminUserDisabled}>Account disabled</Text>
                    ) : null}
                  </View>
                ))}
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
                adjustsFontSizeToFit
                minimumFontScale={0.75}
                numberOfLines={1}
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
    </AppSettingsContext.Provider>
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
    borderWidth: 1,
    height: 280,
    overflow: 'hidden',
    position: 'relative',
  },
  offlineMapAttribution: {
    backgroundColor: 'rgba(255, 255, 255, 0.88)',
    borderRadius: 4,
    bottom: 8,
    paddingHorizontal: 5,
    paddingVertical: 2,
    position: 'absolute',
    right: 8,
  },
  offlineMapAttributionText: {
    color: '#53665A',
    fontSize: 9,
  },
  satelliteMapControl: {
    gap: 6,
    position: 'absolute',
    right: 10,
    top: 10,
    width: 150,
  },
  locationError: {
    backgroundColor: '#FFFFFF',
    borderColor: '#D5DED5',
    borderRadius: 6,
    borderWidth: 1,
    color: '#A52828',
    fontSize: 11,
    padding: 6,
  },
  userLocationHalo: {
    alignItems: 'center',
    backgroundColor: 'rgba(24, 119, 242, 0.22)',
    borderRadius: 14,
    height: 28,
    justifyContent: 'center',
    width: 28,
  },
  userLocationDot: {
    backgroundColor: '#1877F2',
    borderRadius: 7,
    height: 14,
    width: 14,
  },
  satelliteMapButtonSelected: {
    backgroundColor: '#DCE8CE',
  },
  mapZoomControls: {
    gap: 8,
    position: 'absolute',
    right: 10,
    top: 108,
    zIndex: 2,
  },
  mapZoomButton: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: '#D5DED5',
    borderRadius: 8,
    borderWidth: 1,
    elevation: 3,
    height: 42,
    justifyContent: 'center',
    shadowColor: '#183B2A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.18,
    shadowRadius: 2,
    width: 42,
  },
  mapZoomButtonDisabled: {
    opacity: 0.45,
  },
  mapZoomButtonText: {
    color: '#183B2A',
    fontSize: 26,
    fontWeight: '600',
    lineHeight: 30,
    textAlign: 'center',
  },
  offlineMapButton: {
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    borderColor: '#286343',
    borderRadius: 8,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 40,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  offlineMapButtonText: {
    color: '#183B2A',
    fontSize: 11,
    fontWeight: '700',
    textAlign: 'center',
  },
  mapBoundaryLegend: {
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    borderColor: '#D5DED5',
    borderRadius: 8,
    borderWidth: 1,
    left: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    position: 'absolute',
    top: 10,
  },
  mapBoundaryLegendDark: {
    backgroundColor: '#1A281F',
    borderColor: '#394A3F',
  },
  mapLegendTitle: {
    color: '#183B2A',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 4,
  },
  mapLegendRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 7,
  },
  mapLegendIcon: {
    fontSize: 14,
    textAlign: 'center',
    width: 20,
  },
  parkBoundarySwatch: {
    backgroundColor: '#286343',
    height: 3,
    width: 18,
  },
  trailLegendSwatch: {
    borderRadius: 2,
    height: 4,
    width: 18,
  },
  mapBoundaryLegendText: {
    color: '#286343',
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 18,
  },
  mapPlacesHint: {
    color: '#53665A',
    fontSize: 10,
    marginTop: 2,
  },
  mapCaption: {
    color: '#53665A',
    fontSize: 14,
    marginBottom: 18,
    marginTop: 8,
  },
  pinDateFilter: {
    backgroundColor: '#F5F8F4',
    borderColor: '#D5DED5',
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 12,
    padding: 10,
  },
  pinDateFilterLabel: {
    color: '#183B2A',
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 8,
    marginTop: 10,
  },
  pinDateFilterOptions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  pinDateFilterOption: {
    backgroundColor: '#FFFFFF',
    borderColor: '#B9C8BC',
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  pinDateFilterOptionSelected: {
    backgroundColor: '#E8F1EA',
    borderColor: '#286343',
  },
  pinDateFilterOptionText: {
    color: '#53665A',
    fontSize: 12,
    fontWeight: '600',
  },
  pinDateFilterOptionTextSelected: {
    color: '#183B2A',
  },
  pinDateFilterCount: {
    color: '#53665A',
    fontSize: 11,
    marginTop: 7,
  },
  mapPinMarker: {
    alignItems: 'center',
    height: 34,
    position: 'relative',
    width: 30,
  },
  mapPinHead: {
    alignItems: 'center',
    backgroundColor: '#286343',
    borderColor: '#FFFFFF',
    borderRadius: 15,
    borderWidth: 3,
    elevation: 3,
    height: 30,
    justifyContent: 'center',
    shadowColor: '#183B2A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 2,
    width: 30,
    zIndex: 1,
  },
  mapPinTail: {
    borderLeftColor: 'transparent',
    borderLeftWidth: 7,
    borderRightColor: 'transparent',
    borderRightWidth: 7,
    borderTopColor: '#286343',
    borderTopWidth: 12,
    position: 'absolute',
    top: 22,
  },
  draftMapPinHead: {
    backgroundColor: '#D97706',
  },
  draftMapPinTail: {
    borderTopColor: '#D97706',
  },
  tccPlaceMarker: {
    alignItems: 'center',
    height: 40,
    position: 'relative',
    width: 36,
  },
  tccPlaceHead: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: '#286343',
    borderRadius: 17,
    borderWidth: 2,
    elevation: 3,
    height: 34,
    justifyContent: 'center',
    shadowColor: '#183B2A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 2,
    width: 34,
    zIndex: 1,
  },
  tccPlaceTail: {
    borderLeftColor: 'transparent',
    borderLeftWidth: 8,
    borderRightColor: 'transparent',
    borderRightWidth: 8,
    borderTopColor: '#286343',
    borderTopWidth: 14,
    position: 'absolute',
    top: 26,
  },
  tccPlaceIcon: {
    fontSize: 17,
    lineHeight: 21,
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
  mapPinAddedDate: {
    color: '#53665A',
    fontSize: 11,
    marginTop: 2,
  },
  mapPinPopupDescription: {
    color: '#53665A',
    fontSize: 12,
    lineHeight: 16,
    marginTop: 3,
  },
  mapPinPopupInput: {
    alignSelf: 'stretch',
    backgroundColor: '#FFFFFF',
    borderColor: '#D5DED5',
    borderRadius: 6,
    borderWidth: 1,
    color: '#183B2A',
    fontSize: 13,
    marginTop: 8,
    minHeight: 38,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  mapPinPopupEditDescription: {
    minHeight: 68,
    textAlignVertical: 'top',
  },
  mapPinPopupPhotoActions: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 8,
  },
  mapPinPopupPhotoAction: {
    backgroundColor: '#E8F1EA',
    borderRadius: 6,
    marginRight: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  mapPinPopupPhotoActionText: {
    color: '#286343',
    fontSize: 12,
    fontWeight: '700',
  },
  mapPinPopupPhotoRemove: {
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  mapPinPopupPhotoRemoveText: {
    color: '#A12A24',
    fontSize: 12,
    fontWeight: '700',
  },
  mapPinPopupEditActions: {
    alignItems: 'center',
    flexDirection: 'row',
    marginTop: 2,
  },
  mapPinPopupEditSave: {
    marginRight: 8,
  },
  mapPinPopupEditCancel: {
    marginTop: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  mapPinPopupEditCancelText: {
    color: '#53665A',
    fontSize: 12,
    fontWeight: '700',
  },
  mapPinPopupError: {
    color: '#A12A24',
    fontSize: 11,
    marginTop: 6,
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
  aiChatCard: {
    backgroundColor: '#FFFFFF',
    borderColor: '#D5DED5',
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 16,
    padding: 14,
  },
  aiChatNotice: {
    color: '#53665A',
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 14,
  },
  aiMessageList: {
    marginBottom: 12,
  },
  aiMessageBubble: {
    borderRadius: 14,
    marginBottom: 10,
    maxWidth: '90%',
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  aiAssistantBubble: {
    alignSelf: 'flex-start',
    backgroundColor: '#EEF3ED',
    borderBottomLeftRadius: 4,
  },
  aiUserBubble: {
    alignSelf: 'flex-end',
    backgroundColor: '#286343',
    borderBottomRightRadius: 4,
  },
  aiMessageSender: {
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 4,
  },
  aiMessageText: {
    fontSize: 14,
    lineHeight: 20,
  },
  aiAssistantMessageText: {
    color: '#183B2A',
  },
  aiUserMessageText: {
    color: '#FFFFFF',
  },
  aiComposer: {
    alignItems: 'flex-end',
    borderColor: '#D5DED5',
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    padding: 5,
  },
  aiComposerInput: {
    color: '#183B2A',
    flex: 1,
    fontSize: 15,
    maxHeight: 110,
    minHeight: 42,
    paddingHorizontal: 9,
    paddingVertical: 8,
  },
  aiSendButton: {
    alignItems: 'center',
    backgroundColor: '#286343',
    borderRadius: 8,
    justifyContent: 'center',
    marginLeft: 6,
    minHeight: 40,
    minWidth: 58,
    paddingHorizontal: 10,
  },
  aiSendButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  adminCheckerCard: {
    backgroundColor: '#FFFFFF',
    borderColor: '#D5DED5',
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 16,
    padding: 16,
  },
  adminCheckerRole: {
    color: '#286343',
    fontSize: 14,
    fontWeight: '700',
    marginTop: 8,
  },
  adminCheckerNote: {
    color: '#53665A',
    fontSize: 12,
    lineHeight: 17,
    marginTop: 6,
  },
  adminCheckerWarning: {
    color: '#8A5A00',
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 12,
  },
  adminUserFilterRow: {
    flexDirection: 'row',
    marginBottom: 16,
  },
  adminUserFilterButton: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: '#B9C8BC',
    borderRadius: 8,
    borderWidth: 1,
    flex: 1,
    marginRight: 8,
    paddingHorizontal: 6,
    paddingVertical: 10,
  },
  adminUserFilterButtonSelected: {
    backgroundColor: '#E8F1EA',
    borderColor: '#286343',
  },
  adminUserFilterText: {
    color: '#53665A',
    fontSize: 13,
    fontWeight: '600',
  },
  adminUserFilterTextSelected: {
    color: '#183B2A',
  },
  adminUserCard: {
    backgroundColor: '#FFFFFF',
    borderColor: '#D5DED5',
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 12,
    padding: 16,
  },
  adminUserHeader: {
    alignItems: 'center',
    flexDirection: 'row',
  },
  adminUserRole: {
    backgroundColor: '#E8F1EA',
    borderRadius: 12,
    color: '#286343',
    fontSize: 12,
    fontWeight: '700',
    overflow: 'hidden',
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  adminUserRoleAdmin: {
    backgroundColor: '#DCEBFA',
    color: '#25558A',
  },
  adminUserUid: {
    color: '#53665A',
    fontSize: 11,
    marginTop: 8,
  },
  adminUserDisabled: {
    color: '#A12A24',
    fontSize: 12,
    marginTop: 6,
  },
  scatterChartCard: {
    backgroundColor: '#FFFFFF',
    borderColor: '#D5DED5',
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 16,
    padding: 16,
  },
  scatterChartCaption: {
    color: '#53665A',
    fontSize: 13,
    lineHeight: 18,
    marginTop: 6,
  },
  scatterChart: {
    flexDirection: 'row',
    marginTop: 20,
  },
  scatterYAxisLabelContainer: {
    alignItems: 'center',
    height: 220,
    justifyContent: 'center',
    width: 24,
  },
  scatterYAxisLabel: {
    color: '#263D30',
    fontSize: 12,
    fontWeight: '600',
    position: 'absolute',
    textAlign: 'center',
    transform: [{ rotate: '-90deg' }],
    width: 220,
  },
  scatterYTicks: {
    height: 220,
    justifyContent: 'space-between',
    paddingVertical: 0,
    width: 32,
  },
  scatterTickRow: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
  },
  scatterTickText: {
    color: '#53665A',
    fontSize: 11,
  },
  scatterPlotColumn: {
    flex: 1,
  },
  scatterPlotArea: {
    borderBottomColor: '#7B8A7F',
    borderBottomWidth: 1,
    borderLeftColor: '#7B8A7F',
    borderLeftWidth: 1,
    height: 220,
    marginHorizontal: 8,
    overflow: 'visible',
    position: 'relative',
  },
  scatterHorizontalGrid: {
    backgroundColor: '#E4EAE4',
    height: 1,
    left: 0,
    position: 'absolute',
    right: 0,
  },
  scatterVerticalGrid: {
    backgroundColor: '#E4EAE4',
    bottom: 0,
    position: 'absolute',
    top: 0,
    width: 1,
  },
  scatterPoint: {
    backgroundColor: '#286343',
    borderColor: '#FFFFFF',
    borderRadius: 7,
    borderWidth: 2,
    height: 14,
    position: 'absolute',
    transform: [{ translateX: -7 }, { translateY: -7 }],
    width: 14,
  },
  scatterXTicks: {
    flexDirection: 'row',
    height: 26,
    marginHorizontal: 8,
  },
  scatterXAxisLabel: {
    color: '#263D30',
    fontSize: 13,
    fontWeight: '600',
    marginTop: 2,
    textAlign: 'center',
  },
  scatterLegend: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 14,
  },
  scatterLegendDot: {
    backgroundColor: '#286343',
    borderRadius: 5,
    height: 10,
    marginRight: 7,
    width: 10,
  },
  scatterLegendText: {
    color: '#53665A',
    fontSize: 12,
  },
  scatterScaleNote: {
    color: '#7B8A7F',
    fontSize: 11,
    marginTop: 8,
    textAlign: 'center',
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
  settingsDescription: {
    color: '#53665A',
    fontSize: 14,
    lineHeight: 20,
    marginTop: 6,
  },
  settingsToggleRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 12,
  },
  settingsOptionRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  settingsOption: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: '#B9C8BC',
    borderRadius: 8,
    borderWidth: 1,
    flex: 1,
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: 8,
  },
  settingsOptionSelected: {
    backgroundColor: '#E8F1EA',
    borderColor: '#286343',
  },
  settingsOptionText: {
    color: '#53665A',
    fontSize: 14,
    fontWeight: '600',
  },
  settingsOptionTextSelected: {
    color: '#183B2A',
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
    fontSize: 11,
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
  forgotPasswordButton: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    marginTop: 4,
    minHeight: 40,
  },
  resetStatus: {
    color: '#286343',
    fontSize: 14,
    lineHeight: 20,
    marginTop: 4,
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
