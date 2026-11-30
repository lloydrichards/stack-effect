import { runtime } from "../atom";
import { incrementCounter } from "../counter-client";

export const incrementCounterAtom = runtime.fn(incrementCounter);
