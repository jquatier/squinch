# Orders

A single service, and one of the smallest complete projects here: an API Gateway in
front of three Lambda handlers, a DynamoDB table and an S3 bucket behind them,
and a stream-driven Lambda that keeps an OpenSearch index in step with the
table.

It has one view, with two layout hints. `rows` puts the gateway, the handlers
and the stores on three ranks, and `place sync right-of db` sets the stream
consumer beside the table it reads.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="orders.orders.dark.svg">
    <img alt="Order Service: API Gateway calls the Create, Get and Search handlers; they read and write the Orders Table, Assets and the Search Index; Stream Sync follows the table and updates the index." src="orders.orders.light.svg">
  </picture>
</p>

## Render it

```bash
squinch check examples/orders
```

```bash
squinch render examples/orders --sync
```

The source is [orders.squinch](orders.squinch), and the `.svg` files beside it are what it renders.
