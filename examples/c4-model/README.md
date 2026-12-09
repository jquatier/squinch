# C4 model

The Internet Banking System, the [C4 model's own example](https://c4model.com/example),
redrawn in Squinch: its System Context and Container diagrams, as two views of
one model. The original example is used under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

How the C4 abstractions map:

- A `person` is a Person.
- A `system` is a Software System, drawn as a card. The elements inside it are
  its Containers, with the technology as their `subtitle:`.
- The two systems outside it are not broken down, so each is a single element
  marked `external`.
- A relationship's technology is the edge's `subtitle:`, drawn as a quieter
  line under its label.
- C4 writes each element's description inside its box, and so does
  `show descriptions`.

## System Context

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="c4-model.context.dark.svg">
    <img alt="System Context: the Personal Banking Customer views account balances and makes payments with the Internet Banking System, which sends e-mails through Amazon SES and gets account information from the Core Banking System." src="c4-model.context.light.svg">
  </picture>
</p>

## Containers

This view is scoped to the system, so it is what the system's card opens into:
in the playground or the interactive export, click Internet Banking System in
the context view and the diagram zooms in here.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="c4-model.containers.dark.svg">
    <img alt="Container diagram: inside the Internet Banking System, Static Content delivers the UI, the UI calls the Backend, and the Backend reads and writes the Statement Store and the Database, e-mails customers through Amazon SES and calls the Core Banking System." src="c4-model.containers.light.svg">
  </picture>
</p>

## Render it

```bash
squinch check examples/c4-model
```

```bash
squinch render examples/c4-model --sync
```

The source is [c4-model.squinch](c4-model.squinch), and the `.svg` files beside it are what it renders.
