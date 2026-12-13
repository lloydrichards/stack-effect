import { useAtomSet } from "@effect/atom-react";
import type { CounterHistory, CounterState } from "@repo/domain/Counter";
import { Array as Arr, Cause, Exit, Option } from "effect";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { incrementCounterAtom } from "../lib/atoms/counter-atom";
import { counterError } from "../lib/counter-client";
import {
  loadCounters,
  saveCounter,
  upsertCounter,
} from "../lib/counter-history";

/** `initial` shows a counter the caller already has, such as an MCP tool result. */
export const CounterForm = ({
  initial,
}: {
  initial?: CounterState | undefined;
}) => {
  const [id, setId] = useState<string>(initial?.id ?? "");
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState(initial);
  const [error, setError] = useState("");
  const [counters, setCounters] = useState(() =>
    initial === undefined
      ? loadCounters()
      : upsertCounter(loadCounters(), initial),
  );
  // Each target provides the atom, so the form works over HTTP or through an MCP host.
  const increment = useAtomSet(incrementCounterAtom, { mode: "promiseExit" });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending || id === "") return;

    setPending(true);
    setError("");

    void increment(id)
      .then(
        Exit.match({
          onSuccess: (counter) => {
            saveCounter(counter);
            setCounters((current) => upsertCounter(current, counter));
            setResult(counter);
          },
          onFailure: (cause) => {
            setResult(undefined);
            setError(
              counterError(
                Cause.findErrorOption(cause).pipe(
                  Option.getOrElse(() => ({ _tag: "Defect" })),
                ),
              ),
            );
          },
        }),
      )
      .finally(() => setPending(false));
  };

  return (
    <Card
      className="max-h-[32rem] min-h-0 overflow-auto"
      tabIndex={0}
      role="region"
      aria-label="Cluster counter"
    >
      <CardHeader>
        <CardTitle>
          <h2>Cluster counter</h2>
        </CardTitle>
      </CardHeader>

      <CardContent className="shrink-0">
        <form className="flex shrink-0 flex-col gap-3" onSubmit={submit}>
          <label htmlFor="counter-id">Counter ID</label>
          <Input
            id="counter-id"
            value={id}
            onChange={(event) => setId(event.target.value)}
            required
          />
          <Button type="submit" disabled={pending || id === ""}>
            Increment counter
          </Button>
        </form>

        <p className="mt-4 shrink-0 break-all" role="status">
          {pending
            ? "Incrementing…"
            : error || (result ? `${result.id}: ${result.count}` : "")}
        </p>

        <CounterHistoryTable counters={counters} />
      </CardContent>
    </Card>
  );
};

const CounterHistoryTable = ({ counters }: { counters: CounterHistory }) => {
  return (
    <>
      <h3 className="mt-6 shrink-0 font-medium">Counter history</h3>
      <p className="mb-2 shrink-0 text-sm text-muted-foreground">
        Last values seen by this browser. A counter can change on the server.
      </p>
      {counters.length === 0 ? (
        <p className="text-sm">No counters yet.</p>
      ) : (
        <table aria-label="Counter history" className="w-full text-sm">
          <thead>
            <tr>
              <th scope="col" className="text-left">
                Counter ID
              </th>
              <th scope="col" className="text-right">
                Last value
              </th>
            </tr>
          </thead>
          <tbody>
            {Arr.map(counters, (counter) => (
              <tr key={counter.id} className="border-t">
                <th
                  scope="row"
                  className="break-all py-2 pr-4 text-left font-medium"
                >
                  {counter.id}
                </th>
                <td className="py-2 text-right tabular-nums">
                  {counter.count}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
};
