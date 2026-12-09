# Notifications

A notification pipeline: app events queue up, a worker processes and archives
them, then pushes to the customer.

The example is about motion. Each edge is animated in a way that says what it
carries: `packets` for events entering the queue, a `slow` dashed line for the
archive job, and a `comet` for the push that reaches the customer. The motion
is CSS keyframes inside the SVG, so open the file itself to see it move.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="notifications.pipeline.dark.svg">
    <img alt="Notifications: app events are enqueued, the notifier processes them, archives to the activity log and pushes to the customer." src="notifications.pipeline.light.svg">
  </picture>
</p>

## Render it

```bash
squinch check examples/notifications
```

```bash
squinch render examples/notifications --sync
```

The source is [notifications.squinch](notifications.squinch), and the `.svg` files beside it are what it renders.
