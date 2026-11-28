cmake_minimum_required(VERSION 3.15)

project(FleetEngine)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

option(BUILD_PYTHON_BINDINGS "Build the fleet_engine Python module" ON)
option(BUILD_ENGINE_TESTS "Build native fleet engine tests" ON)
option(BUILD_ENGINE_BENCHMARKS "Build native assignment benchmarks" OFF)

file(GLOB_RECURSE ENGINE_SOURCES CONFIGURE_DEPENDS
    "${CMAKE_CURRENT_SOURCE_DIR}/src/algo/*.cpp"
)

if(BUILD_PYTHON_BINDINGS)
    find_package(Python COMPONENTS Interpreter Development.Module REQUIRED)
    find_package(pybind11 CONFIG REQUIRED)

    pybind11_add_module(fleet_engine
        src/bindings.cpp
        ${ENGINE_SOURCES}
    )

    target_include_directories(fleet_engine PRIVATE
        ${CMAKE_CURRENT_SOURCE_DIR}
    )
endif()

if(BUILD_ENGINE_TESTS)
    enable_testing()
    add_executable(fleet_engine_tests
        tests/engine_tests.cpp
        ${ENGINE_SOURCES}
    )
    target_include_directories(fleet_engine_tests PRIVATE
        ${CMAKE_CURRENT_SOURCE_DIR}
        ${CMAKE_CURRENT_SOURCE_DIR}/src
    )
    add_test(NAME fleet_engine_tests COMMAND fleet_engine_tests)
endif()

if(BUILD_ENGINE_BENCHMARKS)
    add_executable(assignment_bench
        benchmarks/assignment_bench.cpp
        src/algo/AssignmentSolver.cpp
    )
    target_include_directories(assignment_bench PRIVATE
        ${CMAKE_CURRENT_SOURCE_DIR}/src
    )
endif()
