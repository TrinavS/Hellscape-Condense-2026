cmake_minimum_required(VERSION 3.16)

project(RoutingEngine)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

set(PYBIND11_FINDPYTHON ON)

find_package(Python COMPONENTS Interpreter Development.Module REQUIRED)
find_package(pybind11 CONFIG REQUIRED)

find_package(pybind11 CONFIG REQUIRED)

pybind11_add_module(routing_engine
    src/bindings.cpp
    src/graph/Graph.cpp
    src/graph/MapLoader.cpp
    src/algorithm/Astar.cpp
)

target_include_directories(routing_engine PRIVATE include)

add_executable(routing_test
    src/main.cpp
    src/graph/Graph.cpp
    src/graph/MapLoader.cpp
    src/algorithm/Astar.cpp
)

target_include_directories(routing_test PRIVATE include)