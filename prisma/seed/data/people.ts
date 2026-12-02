// The people in the demo data. Names and the two teams come from the owner; the regional head keeps the remaining
// demo people so a second region can be seen.

export type SeedPerson = {
  fullName: string;
  role: "ADMIN" | "SALES_HEAD" | "SALES" | "PRESALES" | "PURCHASE";
  title: string;
  /** Full name of the manager, if any */
  manager?: string;
  email?: string;
};

export const DEMO_PASSWORD = "Progression@123";

const SALES_HEAD = "Vivek Malhotra";
const REGIONAL_HEAD = "Anita Deshmukh";

const sales = (fullName: string, manager: string, title = "Account Manager"): SeedPerson => ({ fullName, role: "SALES", title, manager });

const LEAD_NORTH = "Rakesh Pawar";
const LEAD_SOUTH = "Nitin Singh";

export const PEOPLE: SeedPerson[] = [
  { fullName: "System Administrator", role: "ADMIN", title: "CRM Administrator", email: "admin@progression.com" },
  { fullName: SALES_HEAD, role: "SALES_HEAD", title: "Vice President - Sales" },
  { fullName: REGIONAL_HEAD, role: "SALES_HEAD", title: "Regional Sales Head - West", manager: SALES_HEAD },
  // Two team leads under the sales head; each sees, reviews and targets exactly their own team
  { fullName: LEAD_NORTH, role: "SALES_HEAD", title: "Team Lead - Key Accounts", manager: SALES_HEAD },
  { fullName: LEAD_SOUTH, role: "SALES_HEAD", title: "Team Lead - Enterprise", manager: SALES_HEAD },
  sales("Bansi Dhar", LEAD_NORTH),
  sales("Naresh Kumar", LEAD_NORTH, "Senior Account Manager"),
  sales("Bhushan Khadage", LEAD_NORTH),
  sales("Chirag Kapoor", LEAD_NORTH),
  sales("Rishabh Tyagi", LEAD_NORTH),
  sales("Sajjan Kumar", LEAD_NORTH, "Senior Account Manager"),
  sales("Shafali Rana", LEAD_NORTH, "Key Account Manager"),
  sales("Abhijeet Tripathi", LEAD_NORTH),
  sales("Susanta Praharaj", LEAD_SOUTH),
  sales("Praduman Yadav", LEAD_SOUTH),
  sales("Suman Choudhary", LEAD_SOUTH),
  sales("Girija Sharma", LEAD_SOUTH, "Key Account Manager"),
  sales("Khushbu Raghav", LEAD_SOUTH),
  sales("Jitender Deshwal", REGIONAL_HEAD, "Senior Account Manager"),
  sales("Kamal Thakur", REGIONAL_HEAD),
  sales("Kishan Singh Rathor", REGIONAL_HEAD),
  sales("Joydeep Choudhury", REGIONAL_HEAD),
  { fullName: "Rakesh Yadav", role: "PRESALES", title: "Senior Solution Architect" },
  { fullName: "Amit Rampal", role: "PRESALES", title: "Solution Architect" },
  { fullName: "Ramraj Yadav", role: "PRESALES", title: "Presales Consultant" },
  { fullName: "Pabitra Mohapatra", role: "PRESALES", title: "Presales Consultant" },
  { fullName: "Sunil Kumar", role: "PRESALES", title: "Solution Architect" },
  { fullName: "Neeraj Julius", role: "PURCHASE", title: "Purchase Manager" },
  { fullName: "Deepak Verma", role: "PURCHASE", title: "Purchase Executive" },
];

export function emailOf(p: SeedPerson): string {
  return (
    p.email ??
    p.fullName
      .toLowerCase()
      .replace(/[^a-z ]/g, "")
      .trim()
      .split(/\s+/)
      .join(".") + "@progression.com"
  );
}
