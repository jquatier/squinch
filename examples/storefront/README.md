# Storefront

One model at several altitudes: a customer, a storefront and
an order service, drawn four ways without restating anything.

## Landscape

Each system is a card previewing what is inside it. The edge from the Next.js
app to the order service's gateway is lifted onto the two cards.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="storefront.landscape.dark.svg">
    <img alt="System Landscape: the Customer browses the Storefront, which calls the Order Service over REST." src="storefront.landscape.light.svg">
  </picture>
</p>

## Order Service

`scope orders` opens the system as a boundary around its parts. The storefront
stays on screen as a muted context card, and the handlers stay collapsed as
one card.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="storefront.orders.dark.svg">
    <img alt="Order Service: API Gateway, the API Handlers card and the Orders Table inside the boundary, with the Storefront as context." src="storefront.orders.light.svg">
  </picture>
</p>

## PCI surface

The same scope with `highlight #pci`: everything untagged fades, and two notes
say what an auditor needs to know.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="storefront.orders-pci.dark.svg">
    <img alt="PCI Surface: the Create handler and the Orders Table highlighted, with notes on encryption and audit scope." src="storefront.orders-pci.light.svg">
  </picture>
</p>

## Detail

`expand handlers` opens the nested container as a frame, so both Lambdas are
drawn and the gateway's edges end on them.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="storefront.orders-detail.dark.svg">
    <img alt="Order Service, detail: the API Handlers frame opened to show the Create and Get Lambdas between the gateway and the table." src="storefront.orders-detail.light.svg">
  </picture>
</p>

## Render it

```bash
squinch check examples/storefront
```

```bash
squinch render examples/storefront --sync
```

The source is [storefront.squinch](storefront.squinch), and the `.svg` files beside it are what it renders.
