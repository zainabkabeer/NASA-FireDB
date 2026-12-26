export function formatNumber(value, decimals = 0, fallback = "—") {
  if (value === null || value === undefined || value === "") {
    return fallback;
  }

  const number = Number(value);

  if (!Number.isFinite(number)) {
    return fallback;
  }

  return number.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
}

export function formatMb(value, fallback = "—") {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    return fallback;
  }

  return `${Number(value).toLocaleString(undefined, {
    maximumFractionDigits: 2
  })} MB`;
}

export function formatDateTime(value) {
  if (!value) {
    return "—";
  }

  return String(value).replace("T", " ").replace(/\.\d+$/, "");
}

export function formatTime(value) {
  if (!value) {
    return "";
  }

  const parsed = value instanceof Date ? value : new Date(value);

  if (Number.isNaN(parsed.getTime())) {
    return "";
  }

  return parsed.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  });
}

export function formatYesNo(value) {
  return value ? "YES" : "NO";
}
