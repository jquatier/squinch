# Tables, columns and relationships

Open this when the request asks what is *in* a database or a store: its
tables, their columns or keys, or how many rows of one relate to another. A
database nobody asked to open stays one node, and none of this applies.

## Contents

- [Tables](#tables) — a database as a container of `sys/table` nodes
- [Columns](#columns) — the `fields { }` block, its markers and captions
- [Relationships](#relationships) — `from:` and `to:`, the crow's-foot words

## Tables

A database is one node until the reader asks what is *in* it. Then
write it as a `container` holding one `sys/table` per table: it still draws as
one card where it sits, a dive opens it onto the tables, and a foreign key is
an ordinary labelled edge. A caller points at the container (`svc -> db`) or
at the table it touches (`svc -> db.orders`). `datastore` moves to the tables
— on a container it is a check error — and `icon:` keeps the database's own
mark on the card. A database nobody asked to open stays a node, and so does a
table with no database above it. On a serverless or managed store where the
table is itself the resource you deploy, write one node per table inside the
service that owns it, with no container invented to hold them.

```squinch
system shop "Order Service" {
  svc = aws/lambda "Order Handler"
  container db "Orders DB" {
    icon: aws/rds
    description: "Postgres 16 · 3 tables"
    customers = sys/table "customers" datastore
    orders    = sys/table "orders" datastore {
      subtitle: "partitioned monthly"
      fields {
        id           uuid           pk
        customer_id  uuid           fk ref customers
        status       enum(pending, paid, shipped)
        total        numeric(10,2)
      }
    }
    payments  = sys/table "payments" datastore
    orders   -> customers "customer_id"   // a foreign key, child to parent
    payments -> orders    "order_id"
  }
  svc -> db.orders "writes"
}
view db { scope shop.db }                 // standing in the database: every field
```

## Columns

Only when the request asks what is *in* a store. Any leaf takes a
`fields { }` block (a table, a collection, a topic's payload): one field per
line, the name, the type as the store spells it, then markers in its own words
(`pk`, `hash`, `ttl`, `unique`, `index gsi1`) and an optional `"caption"`.
Copy them from the repo's migrations, Prisma or proto files, never from memory,
and translate the punctuation (`?` → `nullable`, `@id` → `pk`). Mark every key
column — each column of a composite key carries `pk` — and say what a null or
a key pattern *means* in the caption (`gate text nullable "null = all gates"`);
a caption that fits is drawn on the row. A nested field
is a dotted name (`address.city`). `ref <id>` names the column a foreign key
points at — the edge between the two tables stays the relationship. Fields
draw where the table's container is open: every field in a view scoped to it,
and a compact list (the first six, or the table's `preview: [a b]`) wherever
it is expanded. A table at the top level needs `preview <table>`; the
landscape and collapsed cards never change. `preview: none` keeps a table
plain inside an expanded system.

## Relationships

When the request or the schema states how many rows take
part, say it on the edge between the two tables with `from:` and `to:`, one
word per end, both ends or neither. They draw as crow's-foot marks at the
wire's ends, where both tables are drawn.

```squinch
orders      -> customers "customer_id" { from: many         to: one }          // many orders, one customer
orders      -> coupons   "coupon_id"   { from: many         to: zero-or-one }  // the key is nullable
order_items -> orders    "order_id"    { from: one-or-many  to: exactly-one }  // the request states both
products    -- tags                    { from: many         to: many }
```

`from:` counts the rows of the table the edge starts at, `to:` those of the
table it ends at. Six words: `one` and `many` say nothing about optionality;
`exactly-one`, `zero-or-one`, `one-or-many` and `zero-or-many` state it. Write
`one` or `many` unless the request or the schema states optionality. A
nullable key is the usual reason for `zero-or-one`. "At least one" is almost
never in a schema: write `one-or-many` only when the request says it. Put
marks on an edge only when the request or the schema gives the cardinality; a
tables request that states none draws none. Many-to-many is a direct `--`
edge, or a join table with two edges, as the source has it — never invent a
join table. The marks are the whole statement: keep the label for the key
column, not for "1:N". The edge is a plain `->` or `--` between two tables —
no `style:`, no `animate:`, not a service or a person.
