{{stack:#if runtime=bun}}import { layer as PlatformCryptoLayer } from "@effect/platform-bun/BunCrypto";{{stack:/if}}{{stack:#if runtime=node}}import { layer as PlatformCryptoLayer } from "@effect/platform-node/NodeCrypto";{{stack:/if}}{{stack:#if runtime=deno}}import { layer as PlatformCryptoLayer } from "@effect/platform-deno/DenoCrypto";{{stack:/if}}
import { DatabaseLayer } from "@repo/db/Migrations";
import { TodoRepository } from "@repo/db/TodoRepository";
import { Layer } from "effect";

export const TodoRepositoryLayer = TodoRepository.layer.pipe(
  Layer.provide([DatabaseLayer, PlatformCryptoLayer]),
);
