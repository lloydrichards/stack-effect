{{stack:#if runtime=bun}}import { layer as PlatformCryptoLayer } from "@effect/platform-bun/BunCrypto";{{stack:/if}}{{stack:#if runtime=node}}import { layer as PlatformCryptoLayer } from "@effect/platform-node/NodeCrypto";{{stack:/if}}{{stack:#if runtime=deno}}import { layer as PlatformCryptoLayer } from "@effect/platform-deno/DenoCrypto";{{stack:/if}}
import { DatabaseLayer } from "{{stack:dependencyPackage=server-todo-persistence/database}}/Migrations";
import { TodoRepository } from "{{stack:dependencyPackage=server-todo-persistence/database}}/TodoRepository";
import { Layer } from "effect";

export { TodoRepository };

export const TodoRepositoryLayer = TodoRepository.layer.pipe(
  Layer.provide([DatabaseLayer, PlatformCryptoLayer]),
);
