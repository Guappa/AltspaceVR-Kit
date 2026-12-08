import { isCount, isNumber } from "../math/readers.ts";
import { TEXT } from "../text.ts";

// what a message carries once it is JSON
export type Wire = number | string | null | Wire[] | { [name: string]: Wire };

// a value read off the wire is undefined when the field could never have sent it, as null is a value a field may hold
export interface Field<Value> {
  pack(value: Value): Wire;
  read(wire: unknown): Value | undefined;
}

// a field per key of the row, declared in the order the row travels in
export type Schema<Row extends object> = { readonly [Key in keyof Row]-?: Field<Row[Key]> };

const roundTo = (value: number, places: number): number => Math.round(value * 10 ** places) / 10 ** places;

function readKeys<Row extends object>(schema: Schema<Row>, wireOf: (key: string, index: number) => unknown): Row | undefined {
  const read: Partial<Row> = {};
  let index = 0;
  for (const key in schema) {
    const value = schema[key].read(wireOf(key, index));
    if (value === undefined) return undefined;
    read[key] = value;
    index += 1;
  }
  // every key the schema declares was read, so nothing of the row is missing
  return read as Row;
}

// rounded on the way out, so the wire carries no more places than the reader can use
const decimal = (places: number): Field<number> => ({
  pack: (value) => roundTo(value, places),
  read: (wire) => (isNumber(wire) ? wire : undefined),
});

const count: Field<number> = { pack: (value) => value, read: (wire) => (isCount(wire) ? wire : undefined) };

const text = (accepts: (value: string) => boolean): Field<string> => ({
  pack: (value) => value,
  read: (wire) => (typeof wire === "string" && accepts(wire) ? wire : undefined),
});

// a fixed set of words travels as its index in the set, as a word repeated on every row costs more than the row's numbers
const oneOf = <Value extends string>(values: readonly Value[]): Field<Value> => ({
  pack: (value) => values.indexOf(value),
  read: (wire) => (isCount(wire) ? values[wire] : undefined),
});

const orNone = <Value>(field: Field<Value>): Field<Value | null> => ({
  pack: (value) => (value === null ? null : field.pack(value)),
  read: (wire) => (wire === null ? null : field.read(wire)),
});

const listOf = <Value>(field: Field<Value>): Field<Value[]> => ({
  pack: (values) => values.map((value) => field.pack(value)),
  read(wire) {
    if (!Array.isArray(wire)) return undefined;
    const values: Value[] = [];
    for (const item of wire) {
      const value = field.read(item);
      if (value === undefined) return undefined;
      values.push(value);
    }
    return values;
  },
});

// a row travels as a bare array in its schema's order, so a list of them carries no names
function rowOf<Row extends object>(schema: Schema<Row>): Field<Row> {
  const length = Object.keys(schema).length;
  return {
    pack(row) {
      const packed: Wire[] = [];
      for (const key in schema) packed.push(schema[key].pack(row[key]));
      return packed;
    },
    read: (wire) => (Array.isArray(wire) && wire.length === length ? readKeys(schema, (_key, index) => wire[index]) : undefined),
  };
}

export const FIELDS = { decimal, count, text, oneOf, orNone, listOf, rowOf };

// the outermost record travels with its names; the host never hears its own snapshot, so a field its readers reject is reported here
export function packRecord<Row extends object>(row: Row, schema: Schema<Row>): { [name: string]: Wire } {
  const packed: { [name: string]: Wire } = {};
  for (const key in schema) {
    packed[key] = schema[key].pack(row[key]);
    if (schema[key].read(packed[key]) === undefined) console.error(TEXT.snapshots.unreadable(key));
  }
  return packed;
}

// a record comes from another page, so every field is checked before any of it is used
export function readRecord<Row extends object>(wire: unknown, schema: Schema<Row>): Row | null {
  if (wire === null || typeof wire !== "object" || Array.isArray(wire)) return null;
  const fields = wire as Record<string, unknown>;
  return readKeys(schema, (key) => (Object.hasOwn(fields, key) ? fields[key] : undefined)) ?? null;
}
