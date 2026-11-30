// The catalogue: one or two products per Sub BU, enough to run every flow and short enough to read on one screen.
// Prices are per unit in INR (annual for ARR items). Only own-IP products carry a standard cost: it becomes the
// purchase cost of an own-IP line the moment the line is added; purchase costs everything else.
// Admins extend and reprice the catalogue under Admin → Products; the seed never overwrites their changes.

export type SeedProduct = {
  businessUnit: string;
  subBusinessUnit: string;
  oem: string;
  name: string;
  unit: string;
  revenueModel: "ONE_TIME" | "ARR";
  termMonths?: number;
  listPrice: number;
  standardCost?: number;
  hsnSac: string;
};

const p = (businessUnit: string, subBusinessUnit: string, oem: string, name: string, unit: string, revenueModel: "ONE_TIME" | "ARR", listPrice: number, hsnSac: string, extra: Partial<SeedProduct> = {}): SeedProduct =>
  ({ businessUnit, subBusinessUnit, oem, name, unit, revenueModel, listPrice, hsnSac, ...extra });

export const PRODUCTS: SeedProduct[] = [
  // IT Infrastructure
  p("IT Infrastructure", "Server", "HPE", "HPE 2U Rack Server, 2x Xeon Gold, 512 GB", "Nos", "ONE_TIME", 1_150_000, "84715000"),
  p("IT Infrastructure", "Server", "Dell", "Dell 2U Rack Server, 2x Xeon Gold, 512 GB", "Nos", "ONE_TIME", 1_120_000, "84715000"),
  p("IT Infrastructure", "Storage", "HPE", "HPE All-flash array, 100 TB usable, dual controller", "Nos", "ONE_TIME", 6_800_000, "84717020"),
  p("IT Infrastructure", "Laptop", "Lenovo", "Lenovo Business laptop, Core i5, 16 GB, 512 GB SSD", "Nos", "ONE_TIME", 78_000, "84713010"),
  p("IT Infrastructure", "Desktop", "HPI", 'HPI Desktop, Core i5, 16 GB, 512 GB SSD, 24" monitor', "Nos", "ONE_TIME", 62_000, "84714190"),
  p("IT Infrastructure", "Workstation", "Dell", "Dell Tower workstation, Xeon W, 64 GB, RTX A4000", "Nos", "ONE_TIME", 385_000, "84714190"),
  p("IT Infrastructure", "Licence", "VMware", "VMware Virtualisation subscription, per core, 3 years", "Cores", "ONE_TIME", 26_000, "997331"),
  p("IT Infrastructure", "Networking", "Cisco", "Cisco Access switch, 48-port PoE+", "Nos", "ONE_TIME", 245_000, "85176290"),
  p("IT Infrastructure", "Others", "Dell", "Dell Online UPS 10 kVA with batteries", "Nos", "ONE_TIME", 310_000, "85044090"),
  // Cloud
  p("Cloud", "Hosting", "Neon Cloud", "Neon Cloud Virtual compute pool, 64 vCPU / 256 GB", "Pool", "ARR", 2_220_000, "998315", { termMonths: 12, standardCost: 1_598_400 }),
  p("Cloud", "Hosting", "Neon Cloud", "Neon Cloud Block storage, per TB", "TB", "ARR", 78_000, "998315", { termMonths: 12, standardCost: 54_600 }),
  p("Cloud", "Managed Hosting", "Progression", "Progression Managed private cloud with OS and DB management", "Month", "ARR", 7_680_000, "998316", { termMonths: 36, standardCost: 5_376_000 }),
  p("Cloud", "DRaaS", "Neon Cloud", "Neon Cloud DR replication, per protected VM", "VMs", "ARR", 50_400, "998315", { termMonths: 36, standardCost: 34_270 }),
  p("Cloud", "Colo", "Progression", "Progression Rack space 42U with 6 kW power", "Racks", "ARR", 1_380_000, "998315", { termMonths: 36, standardCost: 1_021_200 }),
  p("Cloud", "Public Cloud", "AWS", "AWS Public cloud consumption commitment", "Month", "ARR", 10_200_000, "998315", { termMonths: 12 }),
  p("Cloud", "Licence", "Azure", "Azure Productivity suite, per user", "Users", "ARR", 9_800, "997331", { termMonths: 12 }),
  // Services
  p("Services", "FMS", "Progression", "Progression Onsite L1/L2 engineer (FMS)", "Resources", "ARR", 744_000, "998316", { termMonths: 12, standardCost: 535_680 }),
  p("Services", "NOC", "Progression", "Progression 24x7 NOC monitoring, per device", "Devices", "ARR", 17_400, "998316", { termMonths: 36, standardCost: 10_440 }),
  p("Services", "AMC", "Progression", "Progression Comprehensive AMC, servers and storage", "Year", "ARR", 1_400_000, "998713", { termMonths: 12, standardCost: 1_050_000 }),
  p("Services", "Professional Services", "Progression", "Progression Solution architect, per day", "Days", "ONE_TIME", 28_000, "998313", { standardCost: 15_400 }),
  p("Services", "Backup as a Service", "Veeam", "Veeam Managed backup, per TB protected", "TB", "ARR", 46_800, "998315", { termMonths: 36 }),
  // Cybersecurity
  p("Cybersecurity", "SOC", "Progression", "Progression 24x7 managed SOC (MDR), per EPS tier", "Month", "ARR", 5_040_000, "998316", { termMonths: 36, standardCost: 3_124_800 }),
  p("Cybersecurity", "Licence", "Fortinet", "Fortinet Next-gen firewall appliance", "Nos", "ONE_TIME", 920_000, "85176290"),
  p("Cybersecurity", "Licence", "Crowdstrike", "Crowdstrike Security subscription, per user, annual", "Users", "ARR", 4_800, "997331", { termMonths: 36 }),
  p("Cybersecurity", "Compliance", "Progression", "Progression Compliance consultant, per day", "Days", "ONE_TIME", 24_000, "998313", { standardCost: 13_200 }),
];
