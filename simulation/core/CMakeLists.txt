cmake_minimum_required(VERSION 3.16)

project(RoutingEngine)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

add_executable(routing_test
    src/main.cpp
    src/graph/Graph.cpp
    src/graph/MapLoader.cpp
    src/algorithm/Astar.cpp
)

target_include_directories(routing_test PRIVATE include)