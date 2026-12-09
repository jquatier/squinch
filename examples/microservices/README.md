# Microservices

A storefront, an edge gateway and three services, built to show what zoom is
for. Nothing about the model changes between these pictures; only the view
does.

## Landscape

Five participants and how they talk. Calls between services keep their labels
at this altitude.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="microservices.landscape.dark.svg">
    <img alt="Storefront, landscape: Customer, Storefront, Edge Gateway, and the Catalog, Order and Account services." src="microservices.landscape.light.svg">
  </picture>
</p>

## One service at a time

Each service has a view scoped to it. The service is drawn as a boundary
around its internals, and the neighbours it talks to collapse to context
cards.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="microservices.catalog.dark.svg">
    <img alt="Catalog Service opened: its API, table, search index and sync function, with neighbours as context." src="microservices.catalog.light.svg">
  </picture>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="microservices.orders.dark.svg">
    <img alt="Order Service opened: Orders API, Fulfillment Queue, Fulfillment Worker and the Orders table, with the gateway, Catalog and Account services as context." src="microservices.orders.light.svg">
  </picture>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="microservices.accounts.dark.svg">
    <img alt="Account Service opened, with its callers as context." src="microservices.accounts.light.svg">
  </picture>
</p>

## PCI surface

The order service again, with `highlight #pci` and two notes.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="microservices.orders-pci.dark.svg">
    <img alt="Order Service, PCI surface: the tagged parts highlighted, with notes on card tokens and audit scope." src="microservices.orders-pci.light.svg">
  </picture>
</p>

## A flow

`show flow checkout` numbers the hops of placing an order, in order.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="microservices.checkout.dark.svg">
    <img alt="Placing an order: the checkout flow numbered hop by hop through the Order Service." src="microservices.checkout.light.svg">
  </picture>
</p>

## Full detail

`expand *` opens every system at once.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="microservices.full.dark.svg">
    <img alt="Storefront, full detail: every service opened in one diagram." src="microservices.full.light.svg">
  </picture>
</p>

## Render it

```bash
squinch check examples/microservices
```

```bash
squinch render examples/microservices --sync
```

The source is [shop.squinch](shop.squinch), and the `.svg` files beside it are what it renders.
