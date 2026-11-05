// Client-provided positions are signals for review, not proof of location.
export const MAX_POSITION_ACCURACY_M = 100;
export const MAX_PIN_ADJUSTMENT_M = 100;
export const PHOTO_TOLERANCE_M = 100;
export const MAX_FIX_CAPTURE_GAP_MS = 30_000;

export function validPoint(point) {
  return !!point && Number.isFinite(point.latitude) && Number.isFinite(point.longitude)
    && Math.abs(point.latitude) <= 90 && Math.abs(point.longitude) <= 180;
}

export function validFix(fix) {
  return validPoint(fix) && Number.isFinite(fix.accuracy) && fix.accuracy > 0
    && fix.accuracy <= MAX_POSITION_ACCURACY_M && Number.isFinite(fix.timestamp) && fix.timestamp > 0;
}

export function distanceMeters(a, b) {
  if (!validPoint(a) || !validPoint(b)) return Infinity;
  const radians = Math.PI / 180;
  const lat1 = a.latitude * radians, lat2 = b.latitude * radians;
  const dlat = (b.latitude - a.latitude) * radians;
  const dlng = (b.longitude - a.longitude) * radians;
  const h = Math.sin(dlat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dlng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function validEvidence(evidence, photoCount, now = Date.now()) {
  if (!evidence || !validPoint(evidence.selected) || !validFix(evidence.origin)
      || !Array.isArray(evidence.photos) || evidence.photos.length !== photoCount) return false;
  if (distanceMeters(evidence.selected, evidence.origin) > MAX_PIN_ADJUSTMENT_M) return false;
  if (evidence.origin.timestamp > now + 60_000) return false;
  return evidence.photos.every(photo => validFix(photo)
    && Number.isFinite(photo.capturedAt) && photo.capturedAt > 0 && photo.capturedAt <= now + 60_000
    && Math.abs(photo.timestamp - photo.capturedAt) <= MAX_FIX_CAPTURE_GAP_MS
    && distanceMeters(evidence.selected, photo) <= PHOTO_TOLERANCE_M + photo.accuracy);
}
