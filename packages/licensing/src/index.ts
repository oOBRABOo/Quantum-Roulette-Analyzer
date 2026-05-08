export function hasFeature(features: string[], feature: string) {
  return features.includes(feature);
}
export function isSubscriptionActive(expiresAt?: string | Date | null) {
  if (!expiresAt) return false;
  return new Date(expiresAt).getTime() > Date.now();
}
