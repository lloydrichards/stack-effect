## Check a GitHub issue label decision

Run the fixture from the server directory that contains `src/webhooks/github.ts`.

```sh
{{stack:runCommand}} fixture:github
```

The fixture sends a signed issue event to the handler in process. Opening the issue and repeating the delivery each print `Would add triage to demo/repo#3` and return HTTP 204. A closed issue returns HTTP 204 without a label decision.

To receive deliveries from GitHub, set `GITHUB_WEBHOOK_SECRET` in the server environment and run `{{stack:runCommand}} dev` from the same directory. Configure the repository webhook with the same secret, the **Issues** event, and `application/json`. Use your public HTTPS address followed by `/webhooks/github` as its payload URL.

The generated `GitHubLabels.layer` logs each label decision. To apply labels in GitHub, implement the authenticated add-labels call in `src/webhooks/issue-label.ts`. Adding the same label must be safe if GitHub repeats a delivery. [GitHub's label API](https://docs.github.com/en/rest/issues/labels#add-labels-to-an-issue)
