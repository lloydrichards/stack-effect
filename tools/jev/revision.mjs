// Manual dispatch approves exact SHAs. An automatic review covers the diff
// from the merge base, even if an unrelated change lands on the target branch.
export const currentRevision = async (github, context, env) => {
  const { PR_NUMBER, HEAD_SHA, BASE, BASE_REF } = env;

  const { data } = await github.rest.pulls.get({
    ...context.repo,
    pull_number: Number(PR_NUMBER),
  });

  if (
    data.state !== "open" ||
    data.head.sha !== HEAD_SHA ||
    data.base.ref !== BASE_REF
  )
    return false;

  if (data.base.sha === BASE) return true;

  if (context.eventName !== "workflow_run") return false;

  const mergeBase = async (base) => {
    const result = await github.rest.repos.compareCommitsWithBasehead({
      ...context.repo,
      basehead: base + "..." + HEAD_SHA,
      per_page: 1,
    });

    return result.data.merge_base_commit.sha;
  };

  const original = await mergeBase(BASE);

  return Boolean(original) && original === (await mergeBase(data.base.sha));
};
