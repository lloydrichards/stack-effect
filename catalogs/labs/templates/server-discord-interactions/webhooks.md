## Answer Discord's endpoint check

Run the fixture from the server directory that contains `src/webhooks/discord.ts`.

```sh
{{stack:runCommand}} fixture:discord
```

The fixture generates a temporary key and calls the handler in process. Its signed PING returns HTTP 200 with `{"type":1}`.

To register the endpoint with Discord, set `DISCORD_PUBLIC_KEY` to your application's hex public key in the server environment. Run `{{stack:runCommand}} dev` from the same directory. Set the application's **Interactions Endpoint URL** to your public HTTPS address followed by `/webhooks/discord`. Discord sends a signed PING to verify the address.

The handler verifies the signature before decoding the interaction. Add command handling in `src/webhooks/discord.ts` after verification. [Discord interactions](https://docs.discord.com/developers/interactions/receiving-and-responding)
