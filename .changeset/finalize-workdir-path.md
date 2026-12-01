---
"stack-effect": patch
---

Finalize scripts must now run inside the project. A catalog script whose `workdir` resolves outside the repository, such as `../..`, fails with a catalog validation error before anything runs, and the script prompt and audit list show the folder for scripts that do not run at the project root.
