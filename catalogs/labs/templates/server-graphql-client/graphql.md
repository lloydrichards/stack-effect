## Look up an item through the upstream client

Start the server with **Upstream GraphQL Client** from its directory with `{{stack:runCommand}} dev`. Its `GET /upstream-items/:id` route sends the `FindItem` query to the same server's `/graphql` endpoint by default. In a second terminal, try both IDs.

```sh
curl -i http://127.0.0.1:9000/upstream-items/demo
curl -i http://127.0.0.1:9000/upstream-items/missing
```

Expect HTTP 200 with `{"id":"demo","name":"Demo item"}` for the first request. The second returns HTTP 404 with `{"error":"ItemNotFound"}`. Other upstream GraphQL client errors produce HTTP 502.

To query another server, set `UPSTREAM_GRAPHQL_URL` to its GraphQL endpoint before starting the API. The default URL uses `http://127.0.0.1:<PORT>/graphql`, where `PORT` defaults to 9000. If the upstream schema differs, update the `FindItem` operation and result schema in `src/graphql/Items.ts`. Map the result to the `UpstreamItem` shape to keep the REST response compatible.
