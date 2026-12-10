#!/bin/sh
# Export workspace.dsl to PlantUML (structurizr-dark), then render both views
# with PlantUML, which lays them out with Graphviz dot.
#
# Needs Docker, Java, Graphviz, and the PlantUML jar in PLANTUML_JAR.
# The AWS icons are Structurizr's own amazon-web-services-2023.01 theme, which
# the Structurizr image ships in /usr/local/structurizr-themes. This copies it
# out and serves it on 127.0.0.1:8765, where workspace.dsl's theme line points.
set -e
cd "$(dirname "$0")"
: "${PLANTUML_JAR:?set PLANTUML_JAR to plantuml-1.2026.10.jar}"
IMAGE=structurizr/structurizr:2026.10.26

mkdir -p out && chmod 777 out
C=$(docker create $IMAGE)
docker cp "$C":/usr/local/structurizr-themes out/themes
docker rm "$C" >/dev/null
python3 -m http.server 8765 --bind 127.0.0.1 --directory out/themes >/dev/null 2>&1 &
SERVER=$!
trap 'kill $SERVER' EXIT
sleep 1

docker run --rm --network host -v "$PWD":/w:ro -v "$PWD/out":/out $IMAGE export -w /w/workspace.dsl -f plantuml/structurizr-dark -o /out
for v in landscape full; do
  case $v in landscape) DPI=192;; full) DPI=96;; esac
  java -DPLANTUML_SECURITY_PROFILE=ALLOWLIST -Dplantuml.allowlist.url=http://127.0.0.1:8765/ \
    -jar "$PLANTUML_JAR" -tpng -Sdpi=$DPI out/structurizr-$v.puml
  cp out/structurizr-$v.png $v.png
done
