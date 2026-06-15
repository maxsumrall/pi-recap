# pi-recap

One-line session recaps for Pi.

## Install

```sh
pi install git:github.com/maxsumrall/pi-recap
```

## Commands

- `/recap`: generate and show a fresh recap
- `/recap status`: show model and recap status
- `/recap config`: choose the recap model
- `/recap help`: list recap commands

## Behavior

- Manual `/recap` works on demand.
- Automatic recap runs after 3 idle minutes.
- Automatic recap waits until the session has at least 3 completed assistant turns.
- Automatic recap does not repeat for the same session state.
- Recaps are shown above the editor and stored outside LLM context.
- The default recap model is `openai-codex/gpt-5.4-mini`.

## Prompt

```text
The user stepped away and is coming back. Recap in under 40 words, 1-2 plain sentences, no markdown. Lead with the overall goal and current task, then the one next action. If there is no concrete task, summarize the recent thread instead of saying the goal is to continue the conversation. If a GitHub PR is central, include its URL or number. Skip root-cause narrative, fix internals, secondary to-dos, and em-dash tangents.
```

## Configuration

Run `/recap config` to choose an authenticated text model.

Edit `prompt` to override the recap prompt. It can be a string or an array of strings joined with newlines.

The extension stores its config at:

```text
~/.config/pi/extensions/pi-recap.json
```

```json
{
  "model": "openai-codex/gpt-5.4-mini",
  "prompt": "The user stepped away and is coming back. Recap in under 40 words."
}
```

## Attribution

Based on `@tifan/pi-recap`.
