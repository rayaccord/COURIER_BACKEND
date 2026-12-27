const number = (
  name,
  fallback
) => {
  const value =
    Number(process.env[name]);

  return Number.isFinite(value) && value > 0
    ? value
    : fallback;
};

const waits = (name, fallback) => {
  const list = (process.env[name] || fallback)
    .split(",")
    .map(Number)
    .filter((value) => Number.isFinite(value) && value > 0);

  return list.map((seconds) => seconds * 1000);
};

const settings = {
  assignmentTimeoutSeconds:
    number("ASSIGNMENT_TIMEOUT_SECONDS", 60),

  adminAssignmentTimeoutSeconds:
    number("ADMIN_ASSIGNMENT_TIMEOUT_SECONDS", 300),

  locationStaleSeconds:
    number("LOCATION_STALE_SECONDS", 120),

  defaultRadiusKm:
    number("DEFAULT_RADIUS_KM", 10),

  maxRadiusKm:
    number("MAX_RADIUS_KM", 50),

  geofenceMeters:
    number("GEOFENCE_METERS", 100),

  locationEventSeconds:
    number("LOCATION_EVENT_INTERVAL_SECONDS", 15),

  webhookTimeoutMs:
    number("WEBHOOK_TIMEOUT_SECONDS", 10) * 1000,

  webhookMaxRetryHours:
    number("WEBHOOK_MAX_RETRY_HOURS", 24),

  workerIntervalMs:
    number("WORKER_INTERVAL_SECONDS", 5) * 1000,

  earningsUtcOffsetHours:
    number("EARNINGS_UTC_OFFSET_HOURS", 1),

  deliveryCodeRequired:
    process.env.DELIVERY_CODE_REQUIRED === "true",

  pickupCodeRequired:
    process.env.PICKUP_CODE_REQUIRED === "true",

  deliveryCodeTries:
    number("DELIVERY_CODE_TRIES", 5),

  deliveryCodeLockSeconds:
    number("DELIVERY_CODE_LOCK_SECONDS", 300),

  pickupPhotoMaxMeters:
    number("PICKUP_PHOTO_MAX_METERS", 500),

  courierEmails:
    process.env.COURIER_EMAILS === "on",

  courierEmailOffersPerHour:
    number("COURIER_EMAIL_OFFERS_PER_HOUR", 4),

  courierEmailOfferWaitMs:
    number("COURIER_EMAIL_OFFER_WAIT_SECONDS", 20) * 1000,

  courierEmailRetryMs:
    waits("COURIER_EMAIL_RETRY_SECONDS", "60,300,1800,7200,21600"),

  courierEmailGapMs:
    number("COURIER_EMAIL_GAP_SECONDS", 1) * 1000,
};

export default settings;
