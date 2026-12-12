## Reply to a Slack mention

1. Open the server directory that contains `slack-app.yml`. Point its `request_url` at a public HTTPS address that forwards `/webhooks/slack` to the server. The default server port is `9000`.
2. Create a Slack app from that manifest and install it in your workspace. [Slack app settings](https://api.slack.com/apps)
3. Copy the settings from `.env.slack.example` into the server's `.env`. Set `SLACK_BOT_ENABLED=true`. Use the app ID and signing secret from **Basic Information**, the bot user OAuth token from **OAuth & Permissions**, and the team ID of the Slack workspace where you installed the app.
4. In a POSIX shell, start the server from that directory with the settings in `.env`.

   ```sh
   (
     set -a
     . ./.env
     {{stack:runCommand}} dev
   )
   ```

5. In **Event Subscriptions**, verify the request URL and check that the app subscribes to `app_mention`. Invite the bot to a channel and send `@Stack Effect Chat Bot ping`. The bot replies `pong` in the thread.

To change the reply, edit `packages/chat-bot/src/Bot.ts` from the workspace root and restart the server. Slack can retry deliveries. If replies must be unique, deduplicate events before posting.
