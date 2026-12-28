import { type ReceiptExecutionId, type ReceiptId, ReceiptStatus } from "@repo/domain/Receipt";
import { ReceiptApi } from "@repo/domain/ReceiptApi";
import { Effect } from "effect";
import { FetchHttpClient, HttpClient } from "effect/http";
import { HttpApiClient } from "effect/http-api";

const client = HttpApiClient.make(ReceiptApi, {
  baseUrl: import.meta.env["VITE_SERVER_URL"] || "http://localhost:9000",
}).pipe(
  Effect.provideService(HttpClient.TracerPropagationEnabled, false),
{{stack:#if effectOxlint}}  // oxlint-disable-next-line effecttsgo/strict-effect-provide -- React and Foldkit run these browser requests without an ambient HTTP client.
{{stack:/if}}  Effect.provide(FetchHttpClient.layer),
);

export const startReceipt = Effect.fn("ReceiptClient.start")(function* (
  receiptId: ReceiptId,
) {
  const api = yield* client;
  const { executionId } = yield* api.receipts.start({ payload: { receiptId } });

  return executionId;
});

export const awaitReceipt = Effect.fn("ReceiptClient.await")(function* (
  executionId: ReceiptExecutionId,
) {
  const api = yield* client;
  const status = api.receipts.status({ params: { executionId } });
  let current = yield* status;

  while (ReceiptStatus.guards.Pending(current)) {
    yield* Effect.sleep("500 millis");
    current = yield* status;
  }

  return current;
}, Effect.timeout("30 seconds"));
