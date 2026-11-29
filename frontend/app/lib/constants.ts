import type { UserRole } from "../fleetApi";
import type { Driver, Section, Trip, Vehicle } from "./types";

export const initialVehicles: Vehicle[] = [
  { id: "VH-2048", name: "Bluebird Express", model: "Tata Prima 5530.S", plate: "KA 03 MN 4821", status: "On trip", fuel: "Diesel", level: 68, capacity: "28,000 kg", driver: "Arjun Mehta", route: "Bengaluru → Chennai" },
  { id: "VH-2046", name: "Coastal Runner", model: "Ashok Leyland 1920", plate: "KA 05 PQ 7204", status: "Available", fuel: "Diesel", level: 91, capacity: "16,000 kg", driver: "—", route: "—" },
  { id: "VH-2041", name: "Green Mile", model: "Tata Ultra T.7 EV", plate: "KA 51 AC 1120", status: "On trip", fuel: "EV", level: 42, capacity: "7,500 kg", driver: "Priya Nair", route: "Mysuru → Bengaluru" },
  { id: "VH-2038", name: "Northstar", model: "Eicher Pro 6048", plate: "TN 09 JK 2486", status: "Maintenance", fuel: "Diesel", level: 16, capacity: "35,000 kg", driver: "—", route: "—" },
  { id: "VH-2035", name: "City Hopper", model: "Tata Ace Gold CNG", plate: "KA 01 AB 8316", status: "Available", fuel: "CNG", level: 74, capacity: "750 kg", driver: "—", route: "—" },
  { id: "VH-2029", name: "Sunrise Haul", model: "BharatBenz 3528C", plate: "AP 39 BR 2029", status: "On trip", fuel: "Diesel", level: 23, capacity: "32,000 kg", driver: "Karan Singh", route: "Hyderabad → Vijayawada" },
];

export const initialDrivers: Driver[] = [
  { id: "DR-1024", name: "Arjun Mehta", initials: "AM", contact: "+91 98765 43210", licence: "HMV · KA-0420190012", experience: 8, status: "On trip", fatigue: "Low" },
  { id: "DR-1021", name: "Priya Nair", initials: "PN", contact: "+91 98450 12345", licence: "HMV · KA-0520210008", experience: 5, status: "On trip", fatigue: "Medium" },
  { id: "DR-1018", name: "Karan Singh", initials: "KS", contact: "+91 99887 65432", licence: "HMV · AP-0320170024", experience: 10, status: "On trip", fatigue: "Low" },
  { id: "DR-1016", name: "Meera Iyer", initials: "MI", contact: "+91 98440 72918", licence: "HMV · KA-0820220015", experience: 4, status: "Available", fatigue: "Low" },
  { id: "DR-1012", name: "Rohan Das", initials: "RD", contact: "+91 99001 16234", licence: "HMV · TN-1120180031", experience: 7, status: "Available", fatigue: "High" },
  { id: "DR-1007", name: "Divya Rao", initials: "DR", contact: "+91 98451 60789", licence: "HMV · KA-0720200028", experience: 6, status: "On leave", fatigue: "Low" },
];

export const initialTrips: Trip[] = [
  { id: "TR-0832", vehicle: "Bluebird Express", route: "Bengaluru → Chennai", driver: "Arjun Mehta", status: "In progress", eta: "Today, 2:40 PM", distance: "347 km", fuel: "68%", serviceDate: "2026-11-28" },
  { id: "TR-0829", vehicle: "Green Mile", route: "Mysuru → Bengaluru", driver: "Priya Nair", status: "In progress", eta: "Today, 12:15 PM", distance: "143 km", fuel: "42%", serviceDate: "2026-11-28" },
  { id: "TR-0826", vehicle: "Sunrise Haul", route: "Hyderabad → Vijayawada", driver: "Karan Singh", status: "In progress", eta: "Today, 4:10 PM", distance: "274 km", fuel: "23%", serviceDate: "2026-11-28" },
  { id: "TR-0822", vehicle: "Coastal Runner", route: "Bengaluru → Mangaluru", driver: "Meera Iyer", status: "Scheduled", eta: "Today, 1:30 PM", distance: "351 km", fuel: "91%", serviceDate: "2026-11-28" },
  { id: "TR-0816", vehicle: "City Hopper", route: "Bengaluru city loop", driver: "Rohan Das", status: "Completed", eta: "Yesterday, 5:20 PM", distance: "62 km", fuel: "74%", serviceDate: "2026-11-27" },
];

export const navItems: { label: Section; href: string; icon: string }[] = [
  { label: "Overview", href: "/", icon: "grid" },
  { label: "Live map", href: "/live-map", icon: "map" },
  { label: "Vehicles", href: "/vehicles", icon: "truck" },
  { label: "Drivers", href: "/drivers", icon: "users" },
  { label: "Trips", href: "/trips", icon: "route" },
  { label: "Maintenance", href: "/maintenance", icon: "wrench" },
  { label: "Costing", href: "/costing", icon: "calculator" },
  { label: "RBAC", href: "/rbac", icon: "shield" },
];

export const roleSections: Record<UserRole, Section[]> = {
  ADMIN: ["Overview", "Live map", "Vehicles", "Drivers", "Trips", "Maintenance", "Costing", "RBAC"],
  MANAGER: ["Overview", "Live map", "Vehicles", "Drivers", "Trips", "Maintenance", "Costing"],
  ACCOUNTANT: ["Overview", "Live map", "Vehicles", "Drivers", "Trips", "Costing"],
  HR: ["Overview", "Live map", "Vehicles", "Drivers", "Trips", "Maintenance", "Costing"],
};

export const roleDescriptions: Record<UserRole, string> = {
  ADMIN: "Full workspace access, including creating staff accounts.",
  MANAGER: "Read and write access to vehicles, drivers, trips and costing.",
  ACCOUNTANT: "Read access to fleet data, with read and write access to costing.",
  HR: "Read and write access to driver records, with read access across the fleet.",
};

export const simulationBaseUrl = (process.env.NEXT_PUBLIC_SIMULATION_URL || "http://127.0.0.1:6060").replace(/\/+$/, "");
