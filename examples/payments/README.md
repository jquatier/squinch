# Payments

Card payments across three clouds, drawn with every icon pack in one picture:
Cloudflare and Stripe from `logos`, a Kubernetes ingress and deployment from
`k8s`, the payment service on GKE from `gcp`, compliance on Azure from
`azure`, and settlement on AWS from `aws`.

The money moves down the page: through Cloudflare and the cluster's ingress to
the payment service, out to Stripe, and at close of day to settlement. The
reporting goes out to the side, because everything that touches a card writes
to the audit trail and takes its keys from Key Vault.

Left alone, those edges would leave each box by its bottom and tangle with the
money below. `route … from east` sends each one out of the side it names, past
whatever stands beside it and through the service's frame and the Google Cloud
boundary. Authorize sends two edges out of its east side.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="payments.platform.dark.svg">
    <img alt="Card payments: the shopper pays through the edge to the payment service, which charges Stripe and settles on AWS at close of day; audit and key calls leave eastward to compliance on Azure." src="payments.platform.light.svg">
  </picture>
</p>

## Render it

```bash
squinch check examples/payments
```

```bash
squinch render examples/payments --sync
```

The source is [payments.squinch](payments.squinch), and the `.svg` files beside it are what it renders.
