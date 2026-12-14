# Assistant

A support assistant on a language model, drawn almost entirely with `logos`
marks.

A question comes in through the chat app, and the agent does two things with
it. It retrieves the passages that answer it, and it asks the gateway for a
completion: Claude, hosted, for the hard ones, and a Llama model on the
company's own GPUs for the rest. The help centre is re-embedded whenever an
article changes. Every conversation is scored offline, a person reviews the
low scores, and the scored set trains the self-hosted model overnight.

`sys/api` and `sys/worker` fill in what no vendor draws. The view colours one
tag, `#conversation`, and the legend says what it means: where conversations
are kept once the answer is sent. The agent's two calls, to retrieval and to
the model gateway, and the support lead's reviews carry `animate: comet`, each
in its own colour.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assistant.assistant.dark.svg">
    <img alt="Support assistant: the chat app and agent, retrieval over the help centre, a model gateway routing to Claude or a self-hosted Llama, and an evaluation loop that trains the self-hosted model." src="assistant.assistant.light.svg">
  </picture>
</p>

## Render it

```bash
squinch check examples/assistant
```

```bash
squinch render examples/assistant --sync
```

The source is [assistant.squinch](assistant.squinch), and the `.svg` files beside it are what it renders.
