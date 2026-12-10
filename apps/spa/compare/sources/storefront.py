"""Storefront: one model, two pictures (landscape + full detail), drawn with
the Python "diagrams" library 0.25.1.

Run from this folder:
    python storefront.py
Writes landscape.png and full.png next to this file.
"""

from diagrams import Cluster, Diagram, Edge, Node
from diagrams.aws.analytics import AmazonOpensearchService
from diagrams.aws.compute import Lambda
from diagrams.aws.database import RDS, Dynamodb
from diagrams.aws.integration import SQS
from diagrams.aws.network import APIGateway, CloudFront
from diagrams.aws.storage import S3

# --------------------------------------------------------------------------
# The model
# --------------------------------------------------------------------------

# Systems in left-to-right order of the service row. "parts" are listed in the
# top-to-bottom order wanted inside each column (entry point first).
SYSTEMS = {
    "storefront": dict(
        name="Storefront", desc="React SPA on S3 behind CloudFront", tag=None,
        parts=[
            ("cloudfront", "CloudFront", "CDN · edge cache", CloudFront),
            ("spa", "React SPA", "S3 static site", S3),
        ]),
    "catalog": dict(
        name="Catalog Service", desc="Products, browse and search", tag="public",
        parts=[
            ("catalog_api", "Catalog API", "Lambda · Node 20", Lambda),
            ("products", "Products", "DynamoDB", Dynamodb),
            ("index_sync", "Index Sync", "Lambda · stream consumer", Lambda),
            ("product_index", "Product Index", "OpenSearch", AmazonOpensearchService),
        ]),
    "order": dict(
        name="Order Service", desc="Cart, checkout, fulfillment", tag="PCI",
        parts=[
            ("orders_api", "Orders API", "Lambda · Node 20", Lambda),
            ("fulfil_queue", "Fulfillment Queue", "SQS FIFO", SQS),
            ("fulfil_worker", "Fulfillment Worker", "Lambda · batch 10", Lambda),
            ("orders", "Orders", "DynamoDB", Dynamodb),
        ]),
    "account": dict(
        name="Account Service", desc="Identity and profiles", tag="PCI",
        parts=[
            ("accounts_api", "Accounts API", "Lambda · Node 20", Lambda),
            ("accounts_db", "Accounts DB", "RDS Postgres 16", RDS),
        ]),
}
SERVICE_ROW = ["catalog", "order", "account"]

# Stand-alone elements (not inside a system).
CUSTOMER = ("customer", "Customer", "person")
GATEWAY = ("gateway", "Edge Gateway", "API Gateway · REST", APIGateway)

# Connections: (from, to, label, async, kind)
# kind: "inner" (inside one system), "down" (top-down flow), "side" (between
# the service columns; drawn sideways, so it must not push ranks around).
CONNECTIONS = [
    # inside Storefront
    ("cloudfront", "spa", "origin", False, "inner"),
    # inside Catalog Service
    ("catalog_api", "products", "", False, "inner"),
    ("catalog_api", "product_index", "search", False, "inner"),
    ("products", "index_sync", "product stream", True, "inner"),
    ("index_sync", "product_index", "reindex", False, "inner"),
    # inside Order Service
    ("orders_api", "orders", "", False, "inner"),
    ("orders_api", "fulfil_queue", "enqueue", True, "inner"),
    ("fulfil_queue", "fulfil_worker", "", True, "inner"),
    ("fulfil_worker", "orders", "mark shipped", False, "inner"),
    # inside Account Service
    ("accounts_api", "accounts_db", "", False, "inner"),
    # between systems
    ("customer", "cloudfront", "browses", False, "down"),
    ("cloudfront", "gateway", "REST /api", False, "down"),
    ("gateway", "catalog_api", "browse", False, "down"),
    ("gateway", "orders_api", "checkout", False, "down"),
    ("gateway", "accounts_api", "profile", False, "down"),
    ("orders_api", "catalog_api", "price check", False, "side"),
    ("fulfil_worker", "catalog_api", "decrement stock", False, "side"),
    ("orders_api", "accounts_api", "verify identity", False, "side"),
]

# part id -> system id (stand-alone elements map to themselves)
OWNER = {pid: sid for sid, s in SYSTEMS.items() for pid, *_ in s["parts"]}
OWNER["customer"] = "customer"
OWNER["gateway"] = "gateway"

# --------------------------------------------------------------------------
# Look: diagrams has no built-in theme, so the dark look is set through the
# documented graph_attr / node_attr / edge_attr dictionaries.
# --------------------------------------------------------------------------

BG = "#14181D"
FG = "#E6EDF3"
EDGE = "#8B98A5"
TAG = {  # tag -> (border, fill); the tag text itself is in the label
    None: ("#6E7681", "#1F252C"),
    "public": ("#3FB950", "#16261B"),
    "PCI": ("#F0883E", "#2B1E14"),
}


def graph_attr(**extra):
    attrs = {
        "bgcolor": BG,
        "fontcolor": FG,
        "fontsize": "28",
        "labelloc": "t",
        "pad": "0.5",
        "splines": "ortho",  # diagrams' own default curvestyle
        "newrank": "true",
    }
    attrs.update(extra)
    return attrs


NODE_ATTR = {"fontcolor": FG, "fontsize": "14"}
EDGE_ATTR = {"color": EDGE, "penwidth": "1.4"}
# Edge() sets its own fontcolor/fontsize on every edge, overriding edge_attr,
# so the label look has to be passed to each Edge.
EDGE_LABEL = {"fontcolor": "#C9D1D9", "fontsize": "13"}


def edge(label, is_async, xlabels=False, **extra):
    attrs = dict(EDGE_LABEL)
    attrs.update(extra)
    if is_async:
        attrs["style"] = "dashed"
        label = f"{label} (async)" if label else "async"
    if xlabels and label:
        attrs["xlabel"] = label
        label = ""
    return Edge(label=label, **attrs)


def system_label(sid):
    s = SYSTEMS[sid]
    tag = f"   [{s['tag']}]" if s["tag"] else ""
    return f"{s['name']}{tag}\n{s['desc']}"


def person_node():
    # The stock person icons (onprem/aws User) are dark navy outlines that
    # vanish on a dark background, so the Customer is a plain light box.
    nid, name, desc = CUSTOMER
    return Node(
        f"{name}\n{desc}", nodeid=nid,
        shape="box", style="rounded,filled", fixedsize="false",
        width="1.6", height="0.7", labelloc="c",
        color="#58A6FF", fillcolor="#16263A", penwidth="2", fontsize="14",
    )


def icon_node(spec, **attrs):
    nid, name, desc, cls = spec
    return cls(f"{name}\n{desc}", nodeid=nid, **attrs)


# --------------------------------------------------------------------------
# Landscape: each system is one box.
# --------------------------------------------------------------------------

def draw_landscape():
    with Diagram(
        "Storefront — landscape",
        filename="landscape",
        direction="TB",
        show=False,
        graph_attr=graph_attr(nodesep="1.0", ranksep="1.1", dpi="120",
                              splines="spline"),  # ortho drops the sideways labels here
        node_attr=NODE_ATTR,
        edge_attr=EDGE_ATTR,
    ):
        n = {}
        n["customer"] = person_node()
        for sid in ["storefront"] + SERVICE_ROW:
            border, fill = TAG[SYSTEMS[sid]["tag"]]
            n[sid] = Node(
                system_label(sid), nodeid=sid,
                shape="box", style="rounded,filled", fixedsize="false",
                width="2.8", height="1.0", margin="0.25,0.15", labelloc="c",
                color=border, fillcolor=fill, penwidth="2", fontsize="14",
            )
        n["gateway"] = icon_node(GATEWAY)

        # Merge part-level connections into system-level ones.
        merged = {}
        for a, b, label, is_async, kind in CONNECTIONS:
            sa, sb = OWNER[a], OWNER[b]
            if sa == sb:
                continue
            key = (sa, sb)
            merged.setdefault(key, {"labels": [], "kind": kind})
            if label and label not in merged[key]["labels"]:
                merged[key]["labels"].append(label)
        for (sa, sb), m in merged.items():
            extra = {"constraint": "false"} if m["kind"] == "side" else {}
            n[sa] >> edge("\n".join(m["labels"]), False, **extra) >> n[sb]


# --------------------------------------------------------------------------
# Full detail: systems opened up as clusters.
# --------------------------------------------------------------------------

def draw_full():
    with Diagram(
        "Storefront — full detail",
        filename="full",
        direction="TB",
        show=False,
        graph_attr=graph_attr(nodesep="2.2", ranksep="0.45", dpi="110"),
        node_attr=NODE_ATTR,
        edge_attr=EDGE_ATTR,
    ):
        n = {}
        n["customer"] = person_node()
        for sid in ["storefront"] + SERVICE_ROW:
            border, fill = TAG[SYSTEMS[sid]["tag"]]
            cattrs = {
                "bgcolor": fill, "pencolor": border, "penwidth": "2",
                "fontcolor": FG, "fontsize": "15", "margin": "18",
            }
            if sid == "storefront":
                cattrs["rank"] = "same"  # CloudFront and React SPA side by side
            with Cluster(system_label(sid), graph_attr=cattrs):
                for spec in SYSTEMS[sid]["parts"]:
                    # "group" keeps a service's parts in one straight column
                    extra = {} if sid == "storefront" else {"group": sid}
                    n[spec[0]] = icon_node(spec, **extra)
            if sid == "storefront":
                n["gateway"] = icon_node(GATEWAY)

        for a, b, label, is_async, kind in CONNECTIONS:
            extra = {"constraint": "false"} if kind == "side" else {}
            if (a, b) in SKIP_EDGES:
                # long edge that jumps over parts of the same column: give it
                # no pull, so the column itself stays straight
                extra["weight"] = "0"
            use_x = XLABELS or (a, b) in XLABEL_EDGES
            n[a] >> edge(label, is_async, xlabels=use_x, **extra) >> n[b]


SKIP_EDGES = {("catalog_api", "product_index"), ("orders_api", "orders")}
# xlabels for every edge (placed after routing) were tried and made the
# picture worse (round 7 in log.md), so ordinary labels are kept...
XLABELS = False
# ...except on the one upward call: as an ordinary label it becomes a
# virtual node that dot parks far to the right, dragging the edge with it.
XLABEL_EDGES = {("fulfil_worker", "catalog_api")}


if __name__ == "__main__":
    draw_landscape()
    draw_full()
