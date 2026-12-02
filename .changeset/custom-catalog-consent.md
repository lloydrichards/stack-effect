---
"stack-effect": minor
---

With any custom catalog loaded, including Labs, `--yes` skips all Finalize commands. This includes official install, lint, format, and Git setup because they can run scripts from the generated project. Interactive runs start with every command unselected.

Review the generated files and run the commands you need. To run all Finalize commands in trusted automation, pass `--trust`. See [Finalize consent](https://stack-effect.lloydrichards.dev/how-it-works#finalize-runs-setup-commands-separately).
