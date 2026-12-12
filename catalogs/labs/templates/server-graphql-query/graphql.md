## Query the local catalog

From the directory of a server with **GraphQL Query Endpoint**, run `{{stack:runCommand}} dev`. The server listens on port 9000 by default. In another terminal, send the item ID as a query variable.

```sh
curl -i http://127.0.0.1:9000/graphql \
  -H 'Content-Type: application/json' \
  -d '{"query":"query Find($id: ID!) { item(id: $id) { id name } }","variables":{"id":"demo"}}'
```

The response contains `{"data":{"item":{"id":"demo","name":"Demo item"}}}`. Change the variable to `"missing"` and repeat the request. The server returns HTTP 200 with `data.item` set to `null` and `errors[0].extensions.code` set to `ITEM_NOT_FOUND`. An empty ID produces `BAD_USER_INPUT`. An invalid query or malformed JSON request produces HTTP 400.

To query your own data, implement the `CatalogItems` service in `src/services/CatalogItems.ts`. In `src/index.ts`, replace `CatalogItems.layerMemory` in `RouterDependencies` with your layer. Return a `CatalogItem` on success or fail with `CatalogItemNotFound` for a missing ID. The resolver maps that error to `ITEM_NOT_FOUND`.
