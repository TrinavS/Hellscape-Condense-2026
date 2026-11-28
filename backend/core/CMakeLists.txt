cmake_minimum_required(VERSION 3.15)

project(FleetEngine)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

find_package(Python COMPONENTS Interpreter Development.Module REQUIRED)
find_package(pybind11 CONFIG REQUIRED)

file(GLOB_RECURSE ENGINE_SOURCES CONFIGURE_DEPENDS
    "${CMAKE_CURRENT_SOURCE_DIR}/src/algo/*.cpp"
)

pybind11_add_module(fleet_engine
    src/bindings.cpp
    ${ENGINE_SOURCES}
)

target_include_directories(fleet_engine PRIVATE
    ${CMAKE_CURRENT_SOURCE_DIR}
)