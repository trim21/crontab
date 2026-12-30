const SHANGHAI_TIME_ZONE = "Asia/Shanghai";
function getShanghaiParts(date) {
    const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: SHANGHAI_TIME_ZONE,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
    }).formatToParts(date);
    const values = {};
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
export function formatShanghaiDate(date) {
    const parts = getShanghaiParts(new Date(date));
    return `${parts.year}-${parts.month}-${parts.day}`;
}
export function formatShanghaiDateTime(date) {
    const parts = getShanghaiParts(date);
    return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
}
