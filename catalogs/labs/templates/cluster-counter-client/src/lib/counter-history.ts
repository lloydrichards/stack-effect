import { CounterHistory, type CounterState } from "@repo/domain/Counter";
import { Array as Arr, Option, Schema } from "effect";
import { counterBaseUrl } from "./counter-client";

const key = `stack-effect:cluster-counter-history:${encodeURIComponent(counterBaseUrl)}`;

const JsonRows = Schema.fromJsonString(CounterHistory);
const decode = Schema.decodeUnknownOption(JsonRows);
const encode = Schema.encodeOption(JsonRows);

export const loadCounters = (): CounterHistory => {
  let stored: string | null;

  try {
    stored = localStorage.getItem(key);
  } catch {
    return [];
  }

  const result = decode(stored ?? "[]");

  return Option.getOrElse(result, Arr.empty);
};

export const upsertCounter = (
  rows: CounterHistory,
  result: CounterState,
): CounterHistory =>
  Arr.some(rows, (row) => row.id === result.id)
    ? Arr.map(rows, (row) => (row.id === result.id ? result : row))
    : [...rows, result];

export const saveCounter = (result: CounterState) => {
  const encoded = encode(upsertCounter(loadCounters(), result));

  if (Option.isNone(encoded)) return;

  try {
    localStorage.setItem(key, encoded.value);
  } catch {
    // The list still works for the current page when storage is unavailable.
  }
};
