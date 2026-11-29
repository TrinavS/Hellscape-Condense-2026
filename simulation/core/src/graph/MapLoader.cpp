
#include "MapLoader.hpp"

#include <fstream>
#include <iostream>
#include <bit>
#include <cmath>

namespace graph {

namespace {

uint16_t readU16(const std::vector<uint8_t>& data, size_t offset) {
    return static_cast<uint16_t>(data[offset]) |
           (static_cast<uint16_t>(data[offset + 1]) << 8);
}

uint32_t readU32(const std::vector<uint8_t>& data, size_t offset) {
    return static_cast<uint32_t>(data[offset]) |
           (static_cast<uint32_t>(data[offset + 1]) << 8) |
           (static_cast<uint32_t>(data[offset + 2]) << 16) |
           (static_cast<uint32_t>(data[offset + 3]) << 24);
}

uint64_t readU64(const std::vector<uint8_t>& data, size_t offset) {
    return static_cast<uint64_t>(readU32(data, offset)) |
           (static_cast<uint64_t>(readU32(data, offset + 4)) << 32);
}

bool validSection(uint64_t offset, uint64_t count,
                  uint64_t recordSize, size_t fileSize) {
    if (offset > fileSize) return false;
    return count <= (fileSize - offset) / recordSize;
}

}

bool MapLoader::validateHeader(const std::vector<uint8_t>& data) {
    if (data.size() < 64) {
        std::cerr << "Invalid file: incomplete header\n";
        return false;
    }

    if (data[0] != 'W' || data[1] != 'Y' ||
        data[2] != 'F' || data[3] != 'N') {
        std::cerr << "Invalid file magic\n";
        return false;
    }

    const uint16_t version = readU16(data, 4);
    const uint16_t headerSize = readU16(data, 6);
    const uint64_t declaredSize = readU64(data, 56);

    if (version != 1 || headerSize != 64) {
        std::cerr << "Unsupported WYFN format\n";
        return false;
    }

    if (declaredSize != data.size()) {
        std::cerr << "File size mismatch\n";
        return false;
    }

    return true;
}

bool MapLoader::loadHeader(
    const std::vector<uint8_t>& data,
    MapHeader& header
) {
    header.city_count = readU32(data, 8);
    header.route_count = readU32(data, 12);
    header.node_count = readU32(data, 16);
    header.arc_count = readU32(data, 20);

    header.city_offset = readU64(data, 24);
    header.route_offset = readU64(data, 32);
    header.node_offset = readU64(data, 40);
    header.arc_offset = readU64(data, 48);
    header.file_size = readU64(data, 56);

    return true;
}

bool MapLoader::load(
    const std::string& filepath,
    std::vector<models::Node>& nodes,
    std::vector<models::Arc>& arcs
) {
    std::ifstream file(filepath, std::ios::binary | std::ios::ate);

    if (!file) {
        std::cerr << "Could not open map file: " << filepath << '\n';
        return false;
    }

    const auto fileEnd = file.tellg();

    if (fileEnd < 0) {
        std::cerr << "Could not determine file size\n";
        return false;
    }

    const size_t fileSize = static_cast<size_t>(fileEnd);
    std::vector<uint8_t> data(fileSize);

    file.seekg(0);

    if (!data.empty() &&
        !file.read(reinterpret_cast<char*>(data.data()),
                   static_cast<std::streamsize>(data.size()))) {
        std::cerr << "Failed to read map file\n";
        return false;
    }

    if (!validateHeader(data)) {
        return false;
    }

    MapHeader header{};

    if (!loadHeader(data, header)) {
        return false;
    }

    if (!validSection(header.node_offset, header.node_count, 32, fileSize) ||
        !validSection(header.arc_offset, header.arc_count, 20, fileSize)) {
        std::cerr << "Node or arc section is out of bounds\n";
        return false;
    }

    std::vector<models::Node> loadedNodes;
    std::vector<models::Arc> loadedArcs;

    loadedNodes.reserve(header.node_count);
    loadedArcs.reserve(header.arc_count);

    // Load nodes
    for (uint32_t i = 0; i < header.node_count; ++i) {
        const size_t offset =
            static_cast<size_t>(header.node_offset) +
            static_cast<size_t>(i) * 32;

        models::Node node{};

        node.lat = std::bit_cast<double>(readU64(data, offset));
        node.lng = std::bit_cast<double>(readU64(data, offset + 8));

        node.id = readU32(data, offset + 16);
        node.city_id = data[offset + 20];
        node.kind = data[offset + 21];
        node.reserved = readU16(data, offset + 22);

        node.first_arc = readU32(data, offset + 24);
        node.arc_count = readU32(data, offset + 28);

        if (node.id != i ||
            !std::isfinite(node.lat) ||
            !std::isfinite(node.lng) ||
            node.lat < -90.0 || node.lat > 90.0 ||
            node.lng < -180.0 || node.lng > 180.0 ||
            node.first_arc > header.arc_count ||
            node.arc_count > header.arc_count - node.first_arc) {
            std::cerr << "Invalid node record: " << i << '\n';
            return false;
        }

        loadedNodes.push_back(node);
    }

    // Load arcs
    for (uint32_t i = 0; i < header.arc_count; ++i) {
        const size_t offset =
            static_cast<size_t>(header.arc_offset) +
            static_cast<size_t>(i) * 20;

        models::Arc arc{};

        arc.to = readU32(data, offset);
        arc.distance_m = readU32(data, offset + 4);
        arc.travel_time_ds = readU32(data, offset + 8);

        arc.speed_kph = readU16(data, offset + 12);
        arc.road_class = data[offset + 14];
        arc.flags = data[offset + 15];

        arc.route_id = readU16(data, offset + 16);
        arc.reserved = readU16(data, offset + 18);

        if (arc.to >= header.node_count) {
            std::cerr << "Invalid arc destination: " << i << '\n';
            return false;
        }

        loadedArcs.push_back(arc);
    }

    nodes = std::move(loadedNodes);
    arcs = std::move(loadedArcs);

    std::cout << "Map loaded successfully\n";
    std::cout << "Nodes: " << nodes.size() << '\n';
    std::cout << "Arcs: " << arcs.size() << '\n';

    return true;
}

}
