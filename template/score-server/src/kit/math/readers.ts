export const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

export const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
