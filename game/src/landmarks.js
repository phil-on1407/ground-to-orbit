// Altitude milestones from urban landmarks to the International Space Station.

export const LANDMARKS = [
  { id: 'pyramid', name: 'Great Pyramid', altitude: 138, tag: '138 m', color: '#f59e0b' },
  { id: 'eiffel', name: 'Eiffel Tower', altitude: 330, tag: '330 m', color: '#fbbf24' },
  { id: 'landmark81', name: 'Landmark 81', altitude: 461, tag: '461 m', color: '#38bdf8' },
  { id: 'taipei101', name: 'Taipei 101', altitude: 508, tag: '508 m', color: '#22d3ee' },
  { id: 'burj', name: 'Burj Khalifa', altitude: 828, tag: '828 m', color: '#a78bfa' },
  { id: 'fuji', name: 'Mt. Fuji', altitude: 3776, tag: '3.8 km', color: '#e2e8f0' },
  { id: 'kilimanjaro', name: 'Kilimanjaro', altitude: 5895, tag: '5.9 km', color: '#f8fafc' },
  { id: 'k2', name: 'K2 Summit', altitude: 8611, tag: '8.6 km', color: '#cbd5e1' },
  { id: 'everest', name: 'Mt. Everest', altitude: 8849, tag: '8.8 km', color: '#facc15' },
  { id: 'jet', name: 'Jet Cruise', altitude: 12000, tag: '12 km', color: '#60a5fa' },
  { id: 'karman', name: 'Karman Line', altitude: 100000, tag: '100 km', color: '#818cf8' },
  { id: 'iss', name: 'ISS Orbit', altitude: 400000, tag: '400 km', color: '#34d399' },
];

export function formatAltitude(meters) {
  if (meters >= 100000) return `${Math.round(meters / 1000)} km`;
  if (meters >= 10000) return `${(meters / 1000).toFixed(1)} km`;
  if (meters >= 1000) return `${(meters / 1000).toFixed(2)} km`;
  return `${Math.round(meters)} m`;
}

export function getNextLandmark(altitude) {
  for (const mark of LANDMARKS) {
    if (altitude < mark.altitude) return mark;
  }
  return LANDMARKS[LANDMARKS.length - 1];
}

export function getHighestClearedLandmark(altitude) {
  let cleared = null;
  for (const mark of LANDMARKS) {
    if (altitude >= mark.altitude) cleared = mark;
  }
  return cleared;
}
