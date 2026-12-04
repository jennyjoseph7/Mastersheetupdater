export interface FormatterTemplate {
  label: string;
  sourceToTarget: Record<string, string>;
  multiSource?: Record<string, string[]>;
  outputOrder: string[];
  defaults: Record<string, string>;
  normalizeMahindraModels?: boolean;
  normalizeToyotaModels?: boolean;
  splitBySheet?: boolean;
  splitByColumn?: string;
  shortDateFilename?: boolean;
}

const PRESALES_SCHEMA_ORDER = [
  'showroom_code',
  'person_name',
  'phone_number',
  'model_name',
  'interested_vehicle_brand_name',
];

const POSTSALES_SCHEMA_ORDER = [
  'workshop_code',
  'next_service_due',
  'person_name',
  'vehicle_model',
  'reg_number',
  'vin_number',
  'phone_number',
  'alt_phone_number_2',
  'odometer_reading',
  'last_service_date',
  'customer_score',
  'purpose_of_visit',
  'service_due_km',
  'current_km',
];

const PRESALES_MODE_ALIASES: Record<string, string[]> = {
  showroom_code: ['showroom_code', 'Showroom Code', 'Branch', 'Location', 'Branch Name', 'Showroom', 'Dealer', 'Dealership', 'Workshop', 'Workshop Code'],
  person_name: ['person_name', 'Person Name', 'Customer Name', 'CUSTOMER NAME', 'Full Name', 'Name', 'Contact Name'],
  phone_number: ['phone_number', 'Phone Number', 'Customer Mobile', 'Mobile', 'Phone', 'Mobile Number', 'Phone No', 'Contact Number', 'CONTACT NO'],
  model_name: ['model_name', 'Model Name', 'interested_vehicle_name', 'Interested Vehicle Name', 'Vehicle Model', 'Model', 'MODEL', 'Product', 'Variant', 'Interested Vehicle'],
  interested_vehicle_brand_name: ['interested_vehicle_brand_name', 'interested_brand_name', 'Brand', 'Make'],
};

const POSTSALES_MODE_ALIASES: Record<string, string[]> = {
  workshop_code: ['workshop_code', 'Workshop Code', 'Workshop', 'Branch', 'Location', 'Showroom Code', 'Showroom', 'Dealer', 'Dealership'],
  next_service_due: ['next_service_due', 'Next Service', 'Next Service Due', 'Next Service Date', 'Service Due', 'Service Due Date', 'Due Date'],
  person_name: ['person_name', 'Person Name', 'Customer Name', 'CUSTOMER NAME', 'Full Name', 'Name', 'Contact Name'],
  vehicle_model: ['vehicle_model', 'Vehicle Model', 'Model', 'MODEL', 'Model Name', 'Variant', 'Product', 'Interested Vehicle'],
  reg_number: ['reg_number', 'Reg No', 'Registration No', 'Registration Number', 'Vehicle Number', 'Reg No.'],
  vin_number: ['vin_number', 'VIN', 'VIN Number', 'Chassis No', 'Chassis Number', 'Frame #'],
  phone_number: ['phone_number', 'Phone Number', 'Customer Mobile', 'Mobile', 'Phone', 'Mobile Number', 'Phone No', 'Contact Number', 'CONTACT NO'],
  alt_phone_number_2: ['alt_phone_number_2', 'Alt Phone', 'Alternate Mobile', 'Alt Mobile', 'Alternate Mobile No', 'Secondary Mobile'],
  odometer_reading: ['odometer_reading', 'Odometer', 'KM Reading', 'Last Service KM', 'Meter Reading'],
  last_service_date: ['last_service_date', 'Last Service', 'Last Service Date', 'Service Date'],
  customer_score: ['customer_score', 'Customer Score', 'Score', 'Rating'],
  purpose_of_visit: ['purpose_of_visit', 'Purpose of Visit', 'Service Type'],
  service_due_km: ['service_due_km', 'Service Due KM', 'Service Due Km', 'Due KM', 'Next Service KM'],
  current_km: ['current_km', 'Current KM', 'Current Km', 'Current Odometer'],
};

const anantSalesBase: Omit<FormatterTemplate, 'label'> = {
  sourceToTarget: {
    'Customer Name': 'person_name',
    'Customer Phone': 'phone_number',
    'Product Family': 'model_name',
  },
  multiSource: {
    showroom_code: ['showroom_code', 'Showroom Code'],
    person_name: ['person_name', 'Person Name'],
    phone_number: ['phone_number', 'Phone Number', 'Customer Mobile', 'Mobile', 'Phone', 'Mobile Number', 'PHONE NUMBER', 'PHONE NO', 'CONTACT NUMBER', 'CONTACT NO'],
    model_name: ['model_name', 'Model Name', 'interested_vehicle_name', 'Interested Vehicle Name', 'Vehicle Model', 'MODEL', 'Product', 'Interested Vehicle', 'VARIANT'],
    interested_vehicle_brand_name: ['interested_vehicle_brand_name', 'Brand'],
  },
  outputOrder: PRESALES_SCHEMA_ORDER,
  defaults: { interested_vehicle_brand_name: 'Mahindra' },
  normalizeMahindraModels: true,
};

export const TEMPLATES: Record<string, FormatterTemplate> = {
  bullmenn_service: {
    label: 'Bullmenn',
    sourceToTarget: {
      'Sale Date': 'purchase_date',
      'Dealer': 'workshop_code',
      'Phone No': 'phone_number',
      'Model': 'vehicle_model',
      'Chassis No': 'vin_number',
      'Sales Customer Name': 'person_name',
      'Vehicle Number': 'reg_number',
      'Last Service Date': 'last_service_date',
      'Service Due Date': 'next_service_due',
    },
    outputOrder: ['workshop_code', 'purchase_date', 'vin_number', 'next_service_due', 'person_name', 'vehicle_model', 'reg_number', 'phone_number', 'alt_phone_number_2', 'last_service_date'],
    defaults: {},
  },
  ambal_erode_service: {
    label: 'Ambal ERODE',
    sourceToTarget: {
      'Dealer Code': 'workshop_code',
      'VIN': 'vin_number',
      'Due Date': 'next_service_due',
      'Cust. Name': 'person_name',
      'Model Name': 'vehicle_model',
      'Registration Num': 'reg_number',
      'Customer Mobile No.': 'phone_number',
      'Last Scheduled Service KM': 'odometer_reading',
      'Last Scheduled Service Date': 'last_service_date',
      'Current Loyalty Points': 'customer_score',
    },
    outputOrder: ['workshop_code', 'vin_number', 'next_service_due', 'person_name', 'vehicle_model', 'reg_number', 'phone_number', 'alt_phone_number_2', 'odometer_reading', 'last_service_date', 'customer_score', 'purpose_of_visit'],
    defaults: { purpose_of_visit: 'yearly service' },
  },
  ambal_saibaba_service: {
    label: 'Ambal SAIBABA',
    sourceToTarget: {
      'Dealer Code': 'workshop_code',
      'VIN': 'vin_number',
      'Due Date': 'next_service_due',
      'Cust. Name': 'person_name',
      'Model Name': 'vehicle_model',
      'Registration Num': 'reg_number',
      'Mobile Number': 'phone_number',
      'Last Scheduled Service KM': 'odometer_reading',
      'Last Scheduled Service Date': 'last_service_date',
      'Current Loyalty Points': 'customer_score',
    },
    outputOrder: ['workshop_code', 'vin_number', 'next_service_due', 'person_name', 'vehicle_model', 'reg_number', 'phone_number', 'alt_phone_number_2', 'odometer_reading', 'last_service_date', 'customer_score', 'purpose_of_visit'],
    defaults: { purpose_of_visit: 'yearly service' },
  },
  suryabala_service: {
    label: 'SURYABALA',
    sourceToTarget: {
      'Customer Name': 'person_name',
      'Contact Number': 'phone_number',
      'Model Name': 'vehicle_model',
      'Registration No.': 'reg_number',
      'Next Service Type': 'service_type',
      'Next Service Date': 'next_service_due',
      'Frame #': 'vin_number',
    },
    outputOrder: ['person_name', 'phone_number', 'vehicle_model', 'reg_number', 'service_type', 'next_service_due', 'vin_number'],
    defaults: {},
  },
  icare_feedback: {
    label: 'ICARE',
    sourceToTarget: {
      'Location Name': 'showroom_code',
      'Bill No': 'lead_tags',
      'Customer': 'person_name',
      'Mobile No': 'phone_number',
    },
    multiSource: {
      lead_tags: ['Bill Number', 'Bill', 'Invoice No'],
      phone_number: ['Mobile Number', 'Phone', 'Contact Number', 'Customer Mobile'],
    },
    outputOrder: ['showroom_code', 'person_name', 'phone_number', 'lead_tags'],
    defaults: {},
  },
  anant_sales: {
    label: 'Anant Cars',
    ...anantSalesBase,
    shortDateFilename: true,
  },
  anant_sales_multisheet: {
    label: 'Anant Cars - Multi-Sheet Branches',
    ...anantSalesBase,
    splitBySheet: true,
    shortDateFilename: true,
  },
  autoengage_marketing_multisheet: {
    label: 'AutoEngage Marketing - Multi-Sheet',
    sourceToTarget: {
      'Name': 'person_name',
      'WhatsApp / Phone Number': 'phone_number',
    },
    multiSource: {
      ...PRESALES_MODE_ALIASES,
      person_name: ['Contact Name', 'Customer Name', ...PRESALES_MODE_ALIASES.person_name],
      phone_number: ['WhatsApp / Phone Number', 'WhatsApp', ...PRESALES_MODE_ALIASES.phone_number],
    },
    outputOrder: PRESALES_SCHEMA_ORDER,
    defaults: {},
    splitBySheet: true,
    shortDateFilename: true,
  },
  singhal_sales: {
    label: 'Singhal',
    sourceToTarget: {
      'CUSTOMER NAME': 'person_name',
      'MOBILE NUMBER': 'phone_number',
      'MODEL': 'interested_vehicle_name',
      'ADDRESS': 'city',
    },
    multiSource: {
      person_name: ['CUSTOMER NAME', 'Customer Name', 'CUSTOMERNAME', 'NAME', 'Full Name'],
      phone_number: ['MOBILE NUMBER', 'Mobile Number', 'PHONE', 'CONTACT NUMBER', 'MOBILE', 'MOBILE NO', 'CONTACT'],
      interested_vehicle_name: ['MODEL', 'Model', 'VEHICLE MODEL', 'CAR MODEL', 'MODEL NAME'],
      city: ['ADDRESS', 'Address', 'CITY', 'City', 'LOCATION'],
    },
    outputOrder: ['person_name', 'phone_number', 'interested_vehicle_name', 'interested_vehicle_brand_name', 'seating_capacity_preference', 'city'],
    defaults: { interested_vehicle_brand_name: 'Volkswagen' },
  },
  fortune_hyryder_sales: {
    label: 'Fortune Hyryder',
    sourceToTarget: {
      'Enquiry Name': 'person_name',
      'MODEL': 'interested_vehicle_name',
      'Contact Number': 'phone_number',
    },
    multiSource: {
      showroom_code: ['Showroom', 'SHOWROOM', 'Branch', 'BRANCH CODE', 'Location Name', 'DEALER CODE'],
      person_name: ['NAMES', 'CUSTOMER NAME', 'CUSTOMERNAME', 'CUSTOMER_NAME', 'ENQUIRY NAME', 'First Name'],
      phone_number: ['MOBILE NO', 'MOBILE NUMBER', 'MOBILENUMBER', 'MOBILE', 'PHONE NUMBER', 'CONTACT NUMBER', 'CONTACT NO'],
      interested_vehicle_name: ['Model', 'VEHICLE MODEL', 'INTERESTED VEHICLE', 'MODEL NAME'],
    },
    outputOrder: ['showroom_code', 'person_name', 'phone_number', 'interested_vehicle_name', 'interested_vehicle_brand_name'],
    defaults: {
      interested_vehicle_name: 'Urban Cruiser Hyryder',
      interested_vehicle_brand_name: 'Toyota Kirloskar Motor',
    },
  },
  fortune_toyota_post: {
    label: 'Fortune Toyota',
    sourceToTarget: {
      'Service Due Date': 'next_service_due',
      'Workshop': 'workshop_code',
      'Predicted Service Type': 'service_plan_type',
      'Customer Name': 'person_name',
      'Contact Number': 'phone_number',
      'Reg No.': 'reg_number',
      'VIN No.': 'vin_number',
      'Model': 'vehicle_model',
      'Sale Date': 'purchase_date',
    },
    multiSource: {
      next_service_due: ['Service Due', 'Next Service Date', 'NEXT_SERVICE_DUE', 'SERVICE DUE DATE'],
      workshop_code: ['Workshop Code', 'BRANCH', 'Dealer Code', 'WORKSHOP'],
      service_plan_type: ['Predicted Service Type', 'Service Plan Type', 'SERVICE_PLAN_TYPE', 'SERVICE TYPE', 'PREDICTED SERVICE TYPE'],
      phone_number: ['Mobile No', 'Mobile Number', 'MOBILE', 'Phone', 'Customer Mobile', 'CONTACT NUMBER', 'CONTACT NO'],
      reg_number: ['Reg No', 'Registration No', 'Registration Number', 'REG NUMBER', 'VEHICLE NUMBER'],
      vin_number: ['VIN', 'VIN Number', 'Chassis No', 'Chassis Number', 'Frame #', 'CHASSIS NO', 'VIN NO'],
      vehicle_model: ['MODEL', 'Vehicle Model', 'Model Name', 'VEHICLE MODEL'],
      purchase_date: ['Purchase Date', 'Sales Date', 'SALE DATE'],
      person_name: ['Customer Name', 'CUST NAME', 'CLIENT NAME', 'CUSTOMER NAME'],
    },
    outputOrder: ['next_service_due', 'workshop_code', 'service_plan_type', 'person_name', 'phone_number', 'reg_number', 'vin_number', 'vehicle_model', 'purchase_date'],
    defaults: {},
    normalizeToyotaModels: true,
  },
  bimal_sales: {
    label: 'Bimal',
    sourceToTarget: {
      'CUST_NAME': 'person_name',
      'MOBILE': 'phone_number',
      'MODEL_DESC': 'interested_vehicle_name',
      'CITY': 'city',
      'PIN_CD': 'pincode',
      'STATE': 'subdivision_name',
      'ENQ_SOURCE': 'lead_source',
      'DEALER_MAP_CD': 'showroom_code',
    },
    multiSource: {
      person_name: ['CUST_NAME', 'Customer Name', 'CUSTOMER NAME', 'Customer', 'CUST NAME', 'NAME', 'Full Name', 'CUSTOMERNAME'],
      phone_number: ['MOBILE', 'Mobile', 'MOBILE NUMBER', 'Phone', 'PHONE NUMBER', 'Mobile No', 'CONTACT NUMBER', 'CONTACT NO', 'PHONE', 'MOBILE NO'],
      interested_vehicle_name: ['MODEL_DESC', 'Model', 'MODEL', 'Model Description', 'MODEL DESC', 'Vehicle Model', 'VEHICLE MODEL', 'INTERESTED VEHICLE', 'CAR MODEL'],
      city: ['CITY', 'City', 'CITY NAME'],
      pincode: ['PIN_CD', 'Pincode', 'Pin Code', 'PINCODE', 'PIN', 'PIN CODE'],
      subdivision_name: ['STATE', 'State'],
      lead_source: ['ENQ_SOURCE', 'Source', 'Enquiry Source', 'ENQUIRY MODE', 'ENQUIRY SOURCE', 'LEAD SOURCE', 'ENQUIRY_MODE'],
      showroom_code: ['DEALER_MAP_CD', 'Dealer Code', 'Dealer', 'DEALER', 'BRANCH CODE', 'LOC_CD', 'Dealer Map Code', 'DEALER CODE', 'SHOWROOM', 'BRANCH', 'Location Name'],
    },
    outputOrder: ['showroom_code', 'person_name', 'phone_number', 'interested_vehicle_name', 'interested_vehicle_brand_name', 'city', 'pincode', 'subdivision_name', 'lead_source'],
    defaults: { interested_vehicle_brand_name: 'Maruti Suzuki Arena' },
  },
  perfect_riders_service: {
    label: 'Perfect Riders',
    sourceToTarget: {
      'Network Code': 'workshop_code',
      'PERSON_NAME': 'person_name',
      'PHONE_NUMBER': 'phone_number',
      'VEHICLE_MODEL': 'vehicle_model',
      'REG_NUMBER': 'reg_number',
      'Previous Jobcard Date': 'last_service_date',
      'NEXT_SERVICE_DATE': 'next_service_due',
      'Chassis No': 'vin_number',
      'Retail Mobile No': 'alt_phone_number_2',
      'Previous Meter Reading': 'odometer_reading',
    },
    multiSource: {
      workshop_code: ['Workshop Code', 'WORKSHOP', 'Dealer Code', 'BRANCH CODE', 'Dealer Code*', 'Network Code'],
      person_name: ['Customer Name', 'CUSTOMER NAME', 'NAME', 'Full Name', 'PERSON NAME', 'CUST NAME', 'Customer Name*'],
      phone_number: ['Mobile No', 'Mobile Number', 'PHONE', 'Customer Mobile', 'CONTACT NUMBER', 'CONTACT NO', 'PHONE NO', 'Phone No*'],
      vehicle_model: ['MODEL', 'Vehicle Model', 'Model Name', 'VEHICLE MODEL', 'MODEL NAME', 'Model*'],
      reg_number: ['Reg No', 'Registration No', 'Registration Number', 'REG NUMBER', 'VEHICLE NUMBER', 'Reg No.', 'REG NO'],
      last_service_date: ['Last Service', 'Last Service Date', 'LAST SERVICE', 'SERVICE DATE', 'Last Service Date*', 'Previous Jobcard Date'],
      next_service_due: ['Next Service', 'Next Service Date', 'Service Due', 'Service Due Date', 'NEXT SERVICE', 'DUE DATE'],
      vin_number: ['VIN', 'VIN Number', 'Chassis No', 'CHASSIS NO', 'VIN NO', 'Chassis Number', 'Frame #', 'VIN Number*'],
      alt_phone_number_2: ['Retail Mobile No', 'Alt Phone', 'Alternate Mobile', 'Alt Mobile', 'SECONDARY MOBILE', 'Alternate Mobile No'],
      odometer_reading: ['Odometer', 'KM Reading', 'Last Service KM', 'Previous Meter Reading', 'Meter Reading', 'ODOMETER READING'],
    },
    outputOrder: ['workshop_code', 'region_name', 'dealership_id', 'next_service_due', 'person_name', 'vehicle_model', 'reg_number', 'vin_number', 'phone_number', 'alt_phone_number_2', 'odometer_reading', 'last_service_date', 'customer_score', 'purpose_of_visit'],
    defaults: {
      region_name: '',
      dealership_id: '',
      customer_score: '',
      purpose_of_visit: 'yearly service',
    },
  },
  saisamarth_sales: {
    label: 'Saisamarth',
    sourceToTarget: {
      'Customer Name': 'person_name',
      'Contact Number': 'phone_number',
      'Model Variant': 'existing_vehicle_model',
      'Sale Date': 'existing_vehicle_ownership_remarks',
    },
    multiSource: {
      person_name: ['Customer Name', 'CUSTOMER NAME', 'Full Name', 'Name', 'CUSTOMERNAME'],
      phone_number: ['Contact Number', 'CONTACT NUMBER', 'Mobile', 'Phone', 'Mobile Number', 'PHONE NUMBER', 'CONTACT NO'],
      existing_vehicle_model: ['Model Variant', 'Model', 'Variant', 'MODEL VARIANT', 'VEHICLE MODEL'],
      existing_vehicle_ownership_remarks: ['Sale Date', 'SaleDate', 'SALE DATE', 'Purchase Date', 'Date of Sale'],
    },
    outputOrder: ['person_name', 'phone_number', 'existing_vehicle_model', 'existing_vehicle_brand', 'lead_source', 'existing_vehicle_ownership_remarks'],
    defaults: {
      existing_vehicle_brand: 'Honda',
      lead_source: 'UIO Data',
    },
  },
  amrit_honda: {
    label: 'Amrit Honda',
    sourceToTarget: {
      'Showroom Code': 'showroom_code',
      'Person Name': 'person_name',
      'Phone Number': 'phone_number',
      'Interested Vehicle Name': 'interested_vehicle_name',
      'Interested Brand Name': 'interested_brand_name',
      'City': 'city',
      'Pincode': 'pincode',
    },
    multiSource: {
      showroom_code: ['Showroom Code', 'Showroom', 'SHOWROOM', 'Branch', 'BRANCH CODE', 'Location Name', 'DEALER CODE', 'Dealer Code'],
      person_name: ['Person Name', 'Customer Name', 'CUSTOMER NAME', 'CUSTOMERNAME', 'Customer', 'Name', 'Full Name', 'NAMES', 'ENQUIRY NAME'],
      phone_number: ['Phone Number', 'Phone', 'PHONE NUMBER', 'Mobile Number', 'Mobile', 'MOBILE NUMBER', 'Contact Number', 'CONTACT NUMBER', 'Mobile No', 'MOBILE NO', 'Contact', 'CONTACT NO', 'PHONE'],
      interested_vehicle_name: ['Interested Vehicle Name', 'Model', 'Vehicle Model', 'Model Name', 'MODEL', 'Product', 'Interested Vehicle', 'interested_vehicle_name', 'interested_vehicle_name '],
      interested_brand_name: ['Interested Brand Name', 'Brand', 'Make', 'BRAND', 'interested_brand _name', 'interested_brand_name', 'Brand Name', 'Vehicle Brand'],
      city: ['City', 'CITY', 'Address', 'ADDRESS', 'Location'],
      pincode: ['Pincode', 'Pin Code', 'PIN', 'PINCODE', 'PIN_CD', 'PIN CODE'],
    },
    outputOrder: ['showroom_code', 'person_name', 'phone_number', 'interested_vehicle_name', 'interested_brand_name', 'city', 'pincode'],
    defaults: {
      interested_brand_name: 'Honda',
    },
  },
  sky_automobiles: {
    label: 'Sky Automobiles',
    sourceToTarget: {
      'Customer Name': 'person_name',
      'Vehicle Registration Number': 'reg_number',
      'vehicle Model': 'vehicle_model',
      'MOBILE NUMBER': 'phone_number',
      'Next Service Due': 'next_service_due',
      'Service Plan Type': 'service_plan_type',
      'Workshop Code': 'workshop_code',
      'Last Schedule Service date': 'last_service_date',
      'Last Schedule Service Mileage': 'odometer_reading',
      'EW Expiry': 'warranty_expiry_date',
    },
    multiSource: {
      person_name: ['Customer Name', 'CUSTOMER NAME', 'Customer', 'Name', 'Full Name', 'Person Name', 'CUST NAME'],
      reg_number: ['Vehicle Registration Number', 'reg_number', 'Register Number', 'Registration Number', 'Reg Number', 'Reg No', 'Registration No', 'Registration No.', 'REG NUMBER', 'VEHICLE NUMBER', 'register_name'],
      vehicle_model: ['vehicle Model', 'Vehicle Model', 'Model', 'MODEL', 'Model Name', 'MODEL NAME', 'Interested Vehicle'],
      phone_number: ['Phone Number', 'Phone', 'Mobile Number', 'Mobile', 'Mobile No', 'Customer Mobile', 'Contact Number', 'CONTACT NUMBER', 'PHONE NUMBER', 'SALE', 'Sale'],
      next_service_due: ['next_service_due', 'Next Service Due', 'Service Due Date', 'Next Service Date', 'Due Date', 'Service Due'],
      service_plan_type: ['service_plan_type', 'Service Plan Type', 'Service Type', 'Plan Type', 'Predicted Service Type'],
      workshop_code: ['workshop_code', 'Workshop Code', 'Workshop', 'Dealer Code', 'Branch', 'Location Name'],
      last_service_date: ['Last Schedule Service date', 'Last Scheduled Service Date', 'Last Service Date', 'last_service_date'],
      odometer_reading: ['Last Schedule Service Mileage', 'Last Scheduled Service KM', 'Odometer', 'KM Reading', 'odometer_reading'],
      warranty_expiry_date: ['EW Expiry', 'EW Expiry Date', 'EW Valid Date', 'warranty_expiry_date'],
    },
    outputOrder: ['next_service_due', 'service_plan_type', 'person_name', 'phone_number', 'reg_number', 'vehicle_model', 'workshop_code', 'last_service_date', 'odometer_reading', 'warranty_expiry_date'],
    defaults: {
      service_plan_type: 'PMS',
    },
  },
  zedex_presales: {
    label: 'Zedex',
    sourceToTarget: {
      showroom_code: 'showroom_code',
      person_name: 'person_name',
      phone_number: 'phone_number',
      booked_model: 'interested_vehicle_name',
    },
    multiSource: {
      showroom_code: ['showroom_name', 'booked_showroom', 'Showroom', 'Location Name'],
      person_name: ['CUSTOMER NAME', 'ENQUIRY NAME', 'First Name'],
      phone_number: ['MOBILE NO', 'MOBILE NUMBER', 'MOBILE', 'CONTACT NUMBER', 'CONTACT NO'],
      interested_vehicle_name: ['interested_vehicle_brand_name', 'interested_vehicle_name', 'Model', 'VEHICLE MODEL'],
    },
    outputOrder: ['showroom_code', 'person_name', 'phone_number', 'interested_vehicle_name', 'interested_vehicle_brand_name'],
    defaults: {},
  },
};

const anantPostSalesBase: Omit<FormatterTemplate, 'label'> = {
  sourceToTarget: {
    'Contact Name': 'person_name',
    'Phone No': 'phone_number',
    'Model Name': 'vehicle_model',
    'Reg No': 'reg_number',
    'Enquiry Renewal Date': 'next_service_due',
  },
  multiSource: {
    ...POSTSALES_MODE_ALIASES,
    person_name: ['person_name', 'Person Name', 'Customer Name', 'Cust. Name'],
    phone_number: ['phone_number', 'Phone Number', 'Mobile No', 'Mobile Number', 'Customer Phone', 'Contact Number'],
    vehicle_model: ['vehicle_model', 'Vehicle Model', 'Model', 'Product Family'],
    reg_number: ['reg_number', 'Register Number', 'Registration No', 'Registration Number'],
    next_service_due: ['next_service_due', 'Next Service Due', 'Next Service Date', 'Due Date', 'Service Due Date', 'Enquiry Renewal Date'],
  },
  outputOrder: POSTSALES_SCHEMA_ORDER,
  defaults: {},
  shortDateFilename: true,
};

export const ANANT_POSTSALES_SINGLESHEET: FormatterTemplate = {
  label: 'Anant Cars - Sales / Lead Campaign (Post-Sales)',
  ...anantPostSalesBase,
};

export const ANANT_POSTSALES_MULTISHEET: FormatterTemplate = {
  label: 'Anant Cars - Multi-Sheet Branches (Post-Sales)',
  ...anantPostSalesBase,
  splitBySheet: true,
};

/** Fortune Toyota model normalization */
export function normalizeToyotaVehicleModel(raw: unknown): string {
  const orig = String(raw || '').trim();
  if (!orig) return '';
  const s = orig.toLowerCase().replace(/\s+/g, ' ');
  const rules: [string, string][] = [
    ['glanza', 'Glanza'],
    ['urban cruiser taisor', 'Urban Cruiser Taisor'],
    ['urban cruiser hyryder hybrid', 'Urban Cruiser Hyryder Hybrid'],
    ['urban cruiser hyryder', 'Urban Cruiser Hyryder'],
    ['innova hycross hybrid', 'Innova Hycross Hybrid'],
    ['innova hycross', 'Innova Hycross'],
    ['innova crysta', 'Innova Crysta'],
    ['fortuner legender', 'Fortuner Legender'],
    ['fortuner', 'Fortuner'],
    ['camry hybrid', 'Camry Hybrid'],
    ['camry', 'Camry'],
    ['hilux', 'Hilux'],
    ['vellfire', 'Vellfire'],
    ['etios liva', 'Etios Liva'],
    ['etios', 'Etios'],
    ['corolla altis', 'Corolla Altis'],
  ];
  for (const [needle, replacement] of rules) {
    if (s === needle || s.includes(needle)) return replacement;
  }
  return orig;
}

/** Anant Cars Mahindra model normalization */
export function normalizeMahindraVehicleName(raw: unknown): string {
  const orig = String(raw || '').trim();
  if (!orig) return '';
  const s = orig.toLowerCase().replace(/\s+/g, ' ');
  const rules: [string, string][] = [
    ['xuv 3xo ev', 'XUV 3XO EV'],
    ['xuv3xo ev', 'XUV 3XO EV'],
    ['xev 9s', 'XEV 9S'],
    ['xev9s', 'XEV 9S'],
    ['xev 9e', 'XEV 9e'],
    ['xev9e', 'XEV 9e'],
    ['be 6', 'BE 6'],
    ['be6', 'BE 6'],
    ['thar roxx', 'Thar ROXX'],
    ['bolero neo', 'Bolero Neo'],
    ['scorpio n', 'Scorpio-N'],
    ['scorpio-n', 'Scorpio-N'],
    ['scorpio classic', 'Scorpio Classic'],
    ['xuv400 ev', 'XUV400 EV'],
    ['xuv700', 'XUV700'],
    ['xuv 700', 'XUV700'],
    ['xuv 7xo', 'XUV 7XO'],
    ['xuv300', 'XUV300'],
    ['xuv 300', 'XUV300'],
    ['xuv 3xo', 'XUV 3XO'],
    ['xuv3xo', 'XUV 3XO'],
    ['marazzo', 'Marazzo'],
    ['bolero', 'Bolero'],
    ['thar', 'Thar'],
    ['udo', 'UDO'],
  ];
  for (const [needle, replacement] of rules) {
    if (s === needle || s.includes(needle)) return replacement;
  }
  return orig;
}

/** Build target source map from template */
export function buildTargetSources(template: FormatterTemplate): Record<string, string[]> {
  const m: Record<string, string[]> = {};
  function add(target: string, sourceLabel: string) {
    const ck = normalizeHeader(sourceLabel);
    if (!ck) return;
    if (!m[target]) m[target] = [];
    if (!m[target].includes(ck)) m[target].push(ck);
  }
  for (const [src, target] of Object.entries(template.sourceToTarget || {})) {
    add(target, src);
  }
  if (template.multiSource) {
    for (const [target, list] of Object.entries(template.multiSource)) {
      for (const item of list) add(target, item);
    }
  }
  return m;
}

export function normalizeHeader(text: string): string {
  if (!text) return '';
  return String(text).toLowerCase().replace(/[\s._-]+/g, '').replace(/[^a-z0-9]/g, '').trim();
}

export function canonicalHeader(h: unknown): string {
  return normalizeHeader(String(h ?? ''));
}

/**
 * Normalizes phone numbers by removing country/trunk prefixes (11, 12, or 13 digits)
 * and keeping the clean 10-digit number.
 */
export function cleanPhoneNumber(raw: unknown): string {
  if (raw == null) return '';
  let val: unknown = raw;
  if (typeof raw === 'string' && /[eE]/.test(raw)) {
    const n = Number(raw);
    if (Number.isFinite(n)) val = String(Math.round(n));
  }
  const digits = String(val).replace(/\D/g, '');
  if (!digits) return '';
  // slice(-10) strips 11/12/13-digit country & trunk prefixes (e.g. 1..., 91..., 091...)
  if (digits.length > 10) return digits.slice(-10);
  return digits;
}

const ANANT_BRANCH_ABBR: [RegExp, string][] = [
  [/\bBG\s*ROAD\b/i, 'BGR'],
  [/\bMARATHAHALLI\b/i, 'MTH'],
  [/\bMYSORE\s*ROAD\b/i, 'MYR'],
  [/\bSBR\s*(?:KEERTHI\s*MALL)?\b/i, 'SBR'],
  [/\bSPR\s*(?:KITHIMAL)?\b/i, 'SBR'],
  [/\bKR\s*PURAM\b/i, 'KRP'],
  [/\bBGR\b/i, 'BGR'],
  [/\bMTH\b/i, 'MTH'],
  [/\bMYR\b/i, 'MYR'],
  [/\bKRP\b/i, 'KRP'],
];

/**
 * Normalizes Anant Cars sheet names to standard export base names
 * (e.g. TDR_BGR, Enq_BGR_PV, NVD_BGR1, Booking_BGR).
 */
export function formatAnantSheetBase(rawName: string): string {
  const s = String(rawName || '').trim();
  if (!s) return 'Set';

  let branch = '';
  for (const [rx, code] of ANANT_BRANCH_ABBR) {
    if (rx.test(s)) {
      branch = code;
      break;
    }
  }

  if (/^TD\b/i.test(s) && branch) {
    return `TDR_${branch}`;
  }

  const enqMatch = s.match(/\bEnq\s+(PV|EV)\b/i);
  if (enqMatch && branch) {
    return `Enq_${branch}_${enqMatch[1].toUpperCase()}`;
  }

  const nvdMatch = s.match(/\bNVD\s+(2000|1000)\b/i);
  if (nvdMatch && branch) {
    return `NVD_${branch}${nvdMatch[1] === '2000' ? '1' : '2'}`;
  }

  if (/\bBOOKING\b/i.test(s) && branch) {
    return `Booking_${branch}`;
  }

  return s.replace(/[^a-z0-9]+/gi, '_').replace(/^_+|_+$/g, '') || 'Set';
}

export function getNativeMode(tpl: FormatterTemplate): 'presales' | 'postsales' {
  return tpl.outputOrder.includes('next_service_due') || tpl.outputOrder.includes('workshop_code')
    ? 'postsales'
    : 'presales';
}

function collectStandardAliases(mode: 'presales' | 'postsales'): Record<string, string[]> {
  const baseAliases = mode === 'presales' ? PRESALES_MODE_ALIASES : POSTSALES_MODE_ALIASES;
  const order = mode === 'presales' ? PRESALES_SCHEMA_ORDER : POSTSALES_SCHEMA_ORDER;
  const merged: Record<string, string[]> = {};
  for (const key of order) {
    merged[key] = [...(baseAliases[key] || [])];
  }
  for (const tpl of Object.values(TEMPLATES)) {
    if (tpl.splitBySheet) continue;
    for (const [src, target] of Object.entries(tpl.sourceToTarget || {})) {
      const mapped =
        mode === 'presales'
          ? (target === 'workshop_code' ? 'showroom_code' : (target === 'vehicle_model' || target === 'interested_vehicle_name') ? 'model_name' : target)
          : (target === 'showroom_code' ? 'workshop_code' : (target === 'interested_vehicle_name' || target === 'model_name') ? 'vehicle_model' : target);
      if (merged[mapped] && !merged[mapped].includes(src)) merged[mapped].push(src);
    }
    for (const [k, list] of Object.entries(tpl.multiSource || {})) {
      const mapped =
        mode === 'presales'
          ? (k === 'workshop_code' ? 'showroom_code' : (k === 'vehicle_model' || k === 'interested_vehicle_name') ? 'model_name' : k)
          : (k === 'showroom_code' ? 'workshop_code' : (k === 'interested_vehicle_name' || k === 'model_name') ? 'vehicle_model' : k);
      if (merged[mapped]) {
        for (const item of list) {
          if (!merged[mapped].includes(item)) merged[mapped].push(item);
        }
      }
    }
  }
  return merged;
}

export const STANDARD_PRESALES: FormatterTemplate = {
  label: 'Standard (Pre-Sales)',
  sourceToTarget: {},
  multiSource: collectStandardAliases('presales'),
  outputOrder: PRESALES_SCHEMA_ORDER,
  defaults: {},
};

export const STANDARD_POSTSALES: FormatterTemplate = {
  label: 'Standard (Post-Sales)',
  sourceToTarget: {},
  multiSource: collectStandardAliases('postsales'),
  outputOrder: POSTSALES_SCHEMA_ORDER,
  defaults: { purpose_of_visit: 'yearly service' },
};

export function resolveTemplateForMode(templateId: string, mode: 'presales' | 'postsales'): FormatterTemplate {
  if (templateId === 'standard') {
    return mode === 'postsales' ? STANDARD_POSTSALES : STANDARD_PRESALES;
  }
  if (templateId === 'anant_sales_multisheet' && mode === 'postsales') {
    return ANANT_POSTSALES_MULTISHEET;
  }
  if (templateId === 'anant_sales' && mode === 'postsales') {
    return ANANT_POSTSALES_SINGLESHEET;
  }

  const base = TEMPLATES[templateId] || STANDARD_PRESALES;
  if (base.splitBySheet || getNativeMode(base) === mode) {
    return base;
  }

  const crossSourceMap: Record<string, string> = {};
  for (const [src, target] of Object.entries(base.sourceToTarget || {})) {
    if (mode === 'presales') {
      if (target === 'workshop_code') crossSourceMap[src] = 'showroom_code';
      else if (target === 'vehicle_model') crossSourceMap[src] = 'interested_vehicle_name';
      else if (PRESALES_SCHEMA_ORDER.includes(target)) crossSourceMap[src] = target;
    } else {
      if (target === 'showroom_code') crossSourceMap[src] = 'workshop_code';
      else if (target === 'interested_vehicle_name') crossSourceMap[src] = 'vehicle_model';
      else if (POSTSALES_SCHEMA_ORDER.includes(target)) crossSourceMap[src] = target;
    }
  }

  const extraAliases = mode === 'presales' ? PRESALES_MODE_ALIASES : POSTSALES_MODE_ALIASES;
  const mergedMultiSource: Record<string, string[]> = { ...extraAliases };
  for (const [k, list] of Object.entries(base.multiSource || {})) {
    const mappedKey =
      mode === 'presales'
        ? (k === 'workshop_code' ? 'showroom_code' : k === 'vehicle_model' ? 'interested_vehicle_name' : k)
        : (k === 'showroom_code' ? 'workshop_code' : k === 'interested_vehicle_name' ? 'vehicle_model' : k);
    if ((mode === 'presales' ? PRESALES_SCHEMA_ORDER : POSTSALES_SCHEMA_ORDER).includes(mappedKey)) {
      mergedMultiSource[mappedKey] = Array.from(new Set([...list, ...(mergedMultiSource[mappedKey] || [])]));
    }
  }

  return {
    ...base,
    sourceToTarget: crossSourceMap,
    multiSource: mergedMultiSource,
    outputOrder: mode === 'presales' ? PRESALES_SCHEMA_ORDER : POSTSALES_SCHEMA_ORDER,
    defaults:
      mode === 'postsales'
        ? { ...base.defaults, purpose_of_visit: base.defaults?.purpose_of_visit || 'yearly service' }
        : { ...base.defaults },
  };
}
