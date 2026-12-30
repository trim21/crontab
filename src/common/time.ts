const SHANGHAI_TIME_ZONE = "Asia/Shanghai";

interface ShanghaiParts {
  year: string;
  month: string;
  day: string;
  hour: string;
  minute: string;
}

function getShanghaiParts(date: Date): ShanghaiParts {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: SHANGHAI_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  const values: Record<string, string> = {};
  for (const part of parts) {
    values[part.type] = part.value;
  }

  return {
    year: values.year,
    month: values.month,
    day: values.day,
    hour: values.hour,
    minute: values.minute,
  };
}

export function formatShanghaiDate(date: Date | string): string {
  const parts = getShanghaiParts(new Date(date));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function formatShanghaiDateTime(date: Date): string {
  const parts = getShanghaiParts(date);
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
}
