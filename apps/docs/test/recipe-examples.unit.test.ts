import { assert, describe, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { docsOrigin } from "../app/lib/docs-manifest";
import { loadDocMarkdown } from "../scripts/docs-markdown";
import { resolveExample } from "../scripts/recipe-example";

const excerpt = (source: string) =>
  loadDocMarkdown(
    {
      source,
      route: "/examples",
      title: "Examples",
      summary: "",
      group: "Start here",
    },
    new URL("../stories/components/organisms/__fixtures__/", import.meta.url),
  );

describe("BuilderCommand", () => {
  it("wraps only commands longer than 80 characters", async () => {
    const targets = ["server/api:server-http-api"];

    const atLimit = await resolveExample("BuilderCommand", {
      name: "hello-server",
      targets,
    });

    const longer = await resolveExample("BuilderCommand", {
      name: "hello-servers",
      targets,
    });

    assert.strictEqual(
      atLimit.command,
      "bunx stack-effect@latest create hello-server --target server/api:server-http-api",
    );
    assert.strictEqual(
      longer.command,
      "bunx stack-effect@latest create hello-servers \\\n  --target server/api:server-http-api",
    );
  }, 30_000);

  it("keeps the chosen runner and execution switches out of the shared recipe", async () => {
    const targets = [
      "server/api:server-http-api",
      "client-react/web:client-react-http-api",
    ];

    const { command, href } = await resolveExample("BuilderCommand", {
      name: "demo",
      targets,
      runner: "npx",
      config: { runtime: "bun", packageManager: "bun", git: false },
      flags: { dryRun: true, yes: true },
    });

    assert.strictEqual(
      command.replaceAll(" \\\n  ", " "),
      "npx stack-effect@latest create demo --runtime bun --package-manager bun --no-git --yes --dry-run --target server/api:server-http-api --target client-react/web:client-react-http-api",
    );
    const url = new URL(href, docsOrigin);
    assert.strictEqual(url.pathname, "/builder");
    assert.deepStrictEqual(
      [...url.searchParams],
      [
        ["name", "demo"],
        ["runtime", "bun"],
        ["package-manager", "bun"],
        ["no-git", ""],
        ...targets.map((target) => ["target", target]),
      ],
    );
  });
});

it("opens the same bound API Worker in both tools", async () => {
  const from = "workspace/root:workspace-alchemy-cafe";

  const recipe = {
    name: "application",
    targets: [from],
    bindings: [{ from, role: "api", to: "cloudflare-worker/backend" }],
  };

  const builder = await resolveExample("BuilderCommand", recipe);
  const explorer = await resolveExample("ExplorerSelection", recipe);

  const binding = {
    owner: { kind: "workspace", name: "" },
    moduleId: "workspace-alchemy-cafe",
    role: "api",
    target: { kind: "cloudflare-worker", name: "backend" },
  };

  const decode = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Json));

  for (const { href } of [builder, explorer]) {
    const params = new URL(href, docsOrigin).searchParams;

    assert.strictEqual(
      params.get("target"),
      "workspace/application:workspace-alchemy-cafe",
    );
    assert.deepEqual(decode(params.get("bind-target")), binding);
  }

  assert.deepEqual(
    decode(builder.command.split("--bind-target '")[1]?.slice(0, -1)),
    binding,
  );
  assert.include(explorer.tree.selected, "target:cloudflare-worker");
});

describe("ExplorerSelection", () => {
  it("selects Git only on request", async () => {
    const { tree, href } = await resolveExample("ExplorerSelection", {
      targets: ["server/api:server-http-api"],
      config: { git: true },
    });

    assert.include(tree.selected, "module:workspace-devenv-git");
    assert.isFalse(new URL(href, docsOrigin).searchParams.has("no-git"));
  });

  it.effect(
    "exports a nested selection and a link with the two explicit catalogs",
    Effect.fnUntraced(function* () {
      const markdown = yield* excerpt("web-fetch.mdx");

      assert.include(markdown, "- Web Fetch Toolkit (Labs)");
      assert.include(
        markdown,
        "  - AI Chat Service (Official, required)\n    - AI Chat Contracts (Official, required)",
      );
      assert.include(
        markdown,
        `[Open in Explorer](${docsOrigin}/explorer?name=my-app`,
      );
      assert.include(markdown, "catalog=official");
      assert.include(markdown, "labs.json");
      assert.include(markdown, "no-git=");
      assert.notInclude(markdown, "workspace-devenv-git");
    }),
    30_000,
  );
});

it.effect(
  "exports the local Greeting recipe and keeps overrides local to each example",
  Effect.fnUntraced(function* () {
    const markdown = yield* excerpt("greeting.mdx");

    assert.include(markdown, "```sh\nnpx stack-effect@latest create hello");
    assert.include(
      markdown,
      `--catalog 'greeting=${docsOrigin}/registry/v1/greeting.json'`,
    );
    assert.include(markdown, "--show-files");
    assert.include(markdown, "--target app/demo:app-greeting\n```");
    assert.match(markdown, /\[Open in Builder\].*runtime=node/);
    assert.match(markdown, /\[Open in Explorer\].*runtime=bun/);
    assert.notInclude(markdown, "export const");
    assert.notInclude(markdown, "catalog=official");
  }),
);
