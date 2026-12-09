# Products API

A products API on AWS, from the edge to its search index: a shopper reaches
CloudFront, which forwards to a load balancer and a Fargate service inside a
VPC. The service reads and writes a DynamoDB table and queries OpenSearch, and
a Lambda on the table's stream keeps the index up to date.

It is the smallest project here that shows a `zone`: the VPC is drawn around the two nodes it `contains`. The
legend names the two kinds of arrow, and `rows` sets the three ranks.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="products-api.products.dark.svg">
    <img alt="Products API, edge to index: Shopper to CloudFront to an Application Load Balancer and the Products API inside a VPC; the API reads and writes the Products Table and searches the Search Index; a Stream Indexer follows the table and updates the index." src="products-api.products.light.svg">
  </picture>
</p>

## Render it

```bash
squinch check examples/products-api
```

```bash
squinch render examples/products-api --sync
```

The source is [products-api.squinch](products-api.squinch), and the `.svg` files beside it are what it renders.
