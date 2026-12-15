---
description: Update HANDOFF.md so the next conversation can pick up where this one stopped
---

Update `HANDOFF.md` in the repo root (private, git-ignored) so a brand-new conversation can continue from here.

1. Read the current `HANDOFF.md`, then run `git status`, `git branch --show-current` and `git log --oneline -10`.
2. Compare with what happened in this conversation. If nothing changed (no code, data, decision or plan changed), say
   "Nothing new to hand off" and stop without editing.
3. Otherwise edit only the sections that changed:
   - **Current state**: what is live, the `main` commit, extension version, job counts, anything newly set up.
   - **Waiting on him**: unmerged branches, things he must click or check, open questions.
   - **Next steps**: the agreed order, with what is done removed.
   - **Decisions he has made**: add new ones; replace any he changed (newest wins).
   - **Log**: one or two lines at the top for today.
   Keep it short and factual. Use absolute dates. Never write secret values, only variable names.
4. Show him a short list of what you changed in the file.
