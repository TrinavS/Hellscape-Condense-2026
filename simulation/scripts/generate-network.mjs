#!/usr/bin/env node
/*
 * Generate the Wayfinder network artifacts.
 *
 *   node simulation/scripts/generate-network.mjs
 *   node simulation/scripts/generate-network.mjs --seed 42
 *   node simulation/scripts/generate-network.mjs --check
 *
 * Writes network.json, network.bin and network.manifest.json into
 * simulation/static/network/.
 */

import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

import {
  DEFAULT_SEED,
  decodeBinary,
  encodeBinary,
  fnv1a32,
  generateNetwork,
  validateNetwork,
} from "../static/network-core.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const outputDir = path.resolve(here, "../static/network");

function parseArgs(argv) {
  const options = { seed: DEFAULT_SEED, check: false, quiet: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--check") options.check = true;
    else if (arg === "--quiet") options.quiet = true;
    else if (arg === "--seed") options.seed = Number(argv[++i]);
    else if (arg.startsWith("--seed=")) options.seed = Number(arg.slice(7));
    else if (arg === "--help" || arg === "-h") {
      console.log(
        "Usage: node simulation/scripts/generate-network.mjs [--seed N] [--check] [--quiet]",
      );
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  if (!Number.isInteger(options.seed) || options.seed < 0) {
    throw new Error("Seed must be a non-negative integer");
  }
  return options;
}

function formatKm(value) {
  return `${value.toFixed(1)} km`;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const started = performance.now();
  const graph = generateNetwork(options.seed);
  const validation = validateNetwork(graph);

  if (!options.quiet) {
    console.log(`\nWayfinder network — seed ${graph.meta.seed}`);
    console.log("─".repeat(64));
    console.log(
      `Nodes: ${validation.stats.nodes}  Edges: ${validation.stats.edges}  ` +
        `Arcs: ${graph.meta.counts.arcs}  Routes: ${validation.stats.routes}`,
    );
    console.log(
      `Road length: ${formatKm(validation.stats.totalKm)}  ` +
        `Average degree: ${validation.stats.avgDegree.toFixed(2)}  ` +
        `Components: ${validation.stats.components}`,
    );
    console.log("─".repeat(64));
    for (const city of validation.stats.perCity) {
      console.log(
        `  ${city.name.padEnd(10)} ${String(city.nodes).padStart(4)} nodes  ` +
          `${String(city.edges).padStart(4)} edges  ${formatKm(city.km).padStart(10)}`,
      );
    }
    console.log("─".repeat(64));
  }

  if (!validation.ok) {
    console.error("\nValidation failed:");
    for (const error of validation.errors) console.error(`  ✗ ${error}`);
    process.exitCode = 1;
    return;
  }
  if (validation.warnings.length && !options.quiet) {
    for (const warning of validation.warnings) console.warn(`  ! ${warning}`);
  }

  const bin = encodeBinary(graph);
  const decoded = decodeBinary(bin);
  if (decoded.header.nodeCount !== graph.nodes.length) {
    throw new Error("Binary round-trip lost nodes");
  }
  if (decoded.header.arcCount !== graph.meta.counts.arcs) {
    throw new Error("Binary round-trip lost arcs");
  }
  for (let i = 0; i < graph.nodes.length; i++) {
    if (decoded.nodes[i].id !== graph.nodes[i].id) {
      throw new Error(`Binary node order mismatch at ${i}`);
    }
  }

  const json = `${JSON.stringify(graph, null, 2)}\n`;
  const jsonBytes = new TextEncoder().encode(json);
  const manifest = {
    format: graph.meta.format,
    version: graph.meta.version,
    seed: graph.meta.seed,
    generatedAt: graph.meta.generatedAt,
    crs: graph.meta.crs,
    synthetic: graph.meta.synthetic,
    counts: {
      ...graph.meta.counts,
      totalKm: Number(validation.stats.totalKm.toFixed(3)),
      avgDegree: Number(validation.stats.avgDegree.toFixed(3)),
    },
    cities: graph.cities.map((city) => ({
      id: city.id,
      code: city.code,
      name: city.name,
      nodes: city.nodeCount,
      edges: city.edgeCount,
      routes: city.routeIds.length,
    })),
    routes: graph.routes.map((route) => ({
      id: route.id,
      name: route.name,
      cityId: route.cityId,
      roadClass: route.roadClass,
      distanceKm: Number((route.distanceM / 1000).toFixed(2)),
      edges: route.edgeIds.length,
    })),
    files: {
      bin: {
        name: "network.bin",
        bytes: bin.byteLength,
        fnv1a32: fnv1a32(bin),
      },
      json: {
        name: "network.json",
        bytes: jsonBytes.byteLength,
        fnv1a32: fnv1a32(jsonBytes),
      },
    },
    layout: {
      header: 64,
      city: 48,
      route: 40,
      node: 32,
      arc: 20,
      endianness: "little",
      arcOrder: "CSR by source node",
    },
  };

  if (!options.check) {
    await mkdir(outputDir, { recursive: true });
    await Promise.all([
      writeFile(path.join(outputDir, "network.json"), json),
      writeFile(path.join(outputDir, "network.bin"), bin),
      writeFile(
        path.join(outputDir, "network.manifest.json"),
        `${JSON.stringify(manifest, null, 2)}\n`,
      ),
    ]);
  }

  const elapsed = (performance.now() - started).toFixed(0);
  if (!options.quiet) {
    console.log(
      `${options.check ? "Checked" : "Wrote"} network.bin (${(bin.byteLength / 1024).toFixed(1)} KiB), ` +
        `network.json (${(jsonBytes.byteLength / 1024).toFixed(1)} KiB) in ${elapsed} ms`,
    );
    console.log(`Output: ${path.relative(process.cwd(), outputDir)}/`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
