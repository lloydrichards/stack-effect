# Local Effect source

Use the exact `effect` version resolved for the app or package you are changing. Check its `package.json` for an exact pin or its lockfile for the resolved version. For a dependency upgrade, use the target version.

From the workspace root, replace `<version>` below with that version. If you maintain your own root `.gitignore`, include `/.references/` before cloning.

```sh
tag='effect@<version>'
upstream=https://github.com/Effect-TS/effect.git
if [ -d .references/effect/.git ]; then
  git -C .references/effect fetch --depth 1 "$upstream" tag "$tag" &&
    git -C .references/effect switch --detach "$tag"
else
  git clone --depth 1 --branch "$tag" "$upstream" .references/effect
fi
```

To check the release you are reading, run `git -C .references/effect describe --tags --exact-match --match 'effect@*' HEAD`.
