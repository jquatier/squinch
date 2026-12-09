# Checkout

A checkout's round trip, drawn so that motion carries meaning. The order runs
down a blue dotted spine from the shopper to the orders function. The
`OrderPlaced` event fans out to three consumers at three cadences. The receipt
and the tracking update ride long loops back to the shopper as comets.

Every edge moves at its own constant speed, from CSS keyframes alone, so the
SVG needs no script. The system's own `layout` block sets its five ranks, and the view
only asks for `density spacious`.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="checkout.round-trip.dark.svg">
    <img alt="Shop: the shopper checks out through the checkout API to orders, which writes the orders table and publishes OrderPlaced; the event reaches receipts, analytics and fulfilment; the receipt and tracking update return to the shopper." src="checkout.round-trip.light.svg">
  </picture>
</p>

## Render it

```bash
squinch check examples/checkout
```

```bash
squinch render examples/checkout --sync
```

The source is [checkout.squinch](checkout.squinch), and the `.svg` files beside it are what it renders.
