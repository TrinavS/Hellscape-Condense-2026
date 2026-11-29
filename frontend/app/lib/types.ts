export type Section = "Overview" | "Live map" | "Vehicles" | "Drivers" | "Trips" | "Maintenance" | "Costing" | "RBAC";
export type InsightKind = "utilisation" | "fatigue" | "fuel" | "alerts";

export type Vehicle = {
  id: string;
  name: string;
  model: string;
  plate: string;
  status: "Available" | "On trip" | "Maintenance";
  fuel: "Diesel" | "Petrol" | "CNG" | "EV";
  requiredLicenseType?: string;
  level: number | null;
  capacity: string;
  driver: string;
  route: string;
  backendManaged?: boolean;
};

export type Driver = {
  id: string;
  name: string;
  initials: string;
  contact: string;
  licence: string;
  experience: number;
  status: "Available" | "On trip" | "On leave" | "Suspended";
  fatigue: "Low" | "Medium" | "High" | "Not reported";
  backendManaged?: boolean;
};

export type Trip = {
  id: string;
  vehicle: string;
  route: string;
  driver: string;
  status: "In progress" | "Scheduled" | "Completed";
  eta: string;
  distance: string;
  fuel: string;
  serviceDate: string;
};
