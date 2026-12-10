workspace "Storefront" "A microservices web shop on AWS" {

    !identifiers hierarchical
    !impliedRelationships false

    model {
        customer = person "Customer"

        storefront = softwareSystem "Storefront" "React SPA on S3 behind CloudFront" {
            cdn = container "CloudFront" "CDN · edge cache" "AWS CloudFront" {
                tags "Amazon Web Services - CloudFront"
            }
            spa = container "React SPA" "S3 static site" "AWS S3" {
                tags "Amazon Web Services - Simple Storage Service"
            }
        }

        gateway = element "Edge Gateway" "Component" "API Gateway · REST" {
            tags "Amazon Web Services - API Gateway"
        }

        # Top of the picture (defined before the services: the exporter writes elements
        # in the order of their internal ids, which follow definition order)
        customer -> storefront.cdn "browses"
        storefront.cdn -> storefront.spa "origin"
        storefront.cdn -> gateway "REST /api"
        customer -> storefront "browses"
        storefront -> gateway "REST /api"

        catalog = softwareSystem "Catalog Service" "Products, browse and search" {
            tags "public"
            api = container "Catalog API" "Lambda · Node 20" "AWS Lambda" {
                tags "Amazon Web Services - Lambda"
            }
            products = container "Products" "DynamoDB" "AWS DynamoDB" {
                tags "Amazon Web Services - DynamoDB"
            }
            sync = container "Index Sync" "Lambda · stream consumer" "AWS Lambda" {
                tags "Amazon Web Services - Lambda"
            }
            index = container "Product Index" "OpenSearch" "AWS OpenSearch" {
                tags "Amazon Web Services - OpenSearch Service"
            }
        }

        orders = softwareSystem "Order Service" "Cart, checkout, fulfillment" {
            tags "PCI"
            api = container "Orders API" "Lambda · Node 20" "AWS Lambda" {
                tags "Amazon Web Services - Lambda"
            }
            db = container "Orders" "DynamoDB" "AWS DynamoDB" {
                tags "Amazon Web Services - DynamoDB"
            }
            queue = container "Fulfillment Queue" "SQS FIFO" "AWS SQS" {
                tags "Amazon Web Services - Simple Queue Service"
            }
            worker = container "Fulfillment Worker" "Lambda · batch 10" "AWS Lambda" {
                tags "Amazon Web Services - Lambda"
            }
        }

        accounts = softwareSystem "Account Service" "Identity and profiles" {
            tags "PCI"
            api = container "Accounts API" "Lambda · Node 20" "AWS Lambda" {
                tags "Amazon Web Services - Lambda"
            }
            db = container "Accounts DB" "RDS Postgres 16" "AWS RDS" {
                tags "Amazon Web Services - RDS"
            }
        }

        # Inside Catalog Service
        catalog.api -> catalog.products
        catalog.api -> catalog.index "search"
        catalog.products -> catalog.sync "product stream" {
            tags "async"
        }
        catalog.sync -> catalog.index "reindex"

        # Inside Order Service
        orders.api -> orders.db
        orders.api -> orders.queue "enqueue" {
            tags "async"
        }
        orders.queue -> orders.worker "" {
            tags "async"
        }
        orders.worker -> orders.db "mark shipped"

        # Inside Account Service
        accounts.api -> accounts.db

        # Between systems (detail level)
        gateway -> catalog.api "browse"
        gateway -> orders.api "checkout"
        gateway -> accounts.api "profile"
        orders.api -> catalog.api "price check"
        orders.worker -> catalog.api "decrement stock"
        orders.api -> accounts.api "verify identity"

        # Between systems (landscape level, written out because implied relationships are off)
        gateway -> catalog "browse"
        gateway -> orders "checkout"
        gateway -> accounts "profile"
        orders -> catalog "price check, decrement stock"
        orders -> accounts "verify identity"
    }

    views {
        systemLandscape "landscape" {
            title "Storefront — landscape"
            include customer storefront gateway catalog orders accounts
            autoLayout tb 100 900
        }

        container orders "full" {
            title "Storefront — full detail"
            include customer storefront.cdn storefront.spa gateway
            include catalog.api catalog.products catalog.sync catalog.index
            include orders.api orders.queue orders.worker orders.db
            include accounts.api accounts.db
            autoLayout tb 100 900
        }

        styles {
            # Tag colours: green = public, red = PCI (border and title text)
            element "public" {
                stroke #43a047
                color #81c784
            }
            element "PCI" {
                stroke #e53935
                color #ef9a9a
            }
            relationship "Relationship" {
                style solid
            }
            relationship "async" {
                style dashed
            }
        }

        # Structurizr's bundled AWS theme, served locally by render.sh
        theme http://127.0.0.1:8765/amazon-web-services-2023.01/theme.json
    }
}
