// The business only operates in India, so timestamps are always shown in IST
// regardless of the viewing device's own timezone setting.
const TIME_ZONE = "Asia/Kolkata";

export function formatDateTime(value) {
  return new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: TIME_ZONE });
}

export function formatDate(value) {
  return new Date(value).toLocaleDateString("en-IN", { timeZone: TIME_ZONE });
}

export function formatDateLong(value) {
  return new Date(value).toLocaleDateString("en-IN", { dateStyle: "long", timeZone: TIME_ZONE });
}
